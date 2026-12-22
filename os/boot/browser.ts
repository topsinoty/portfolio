import { runtimeSchema } from "~/boot/schema";
import { checked, decode, type Fingerprint, type Link } from "~/usr/lib/runtime/core";
import { link } from "~/usr/lib/runtime/core/port";
import { createCompositor } from "~/boot/compositor";
import { createTranscripts } from "~/boot/transcripts";
import type { Display, System } from "~/boot/display/types";
import { remoteFiles, type FsStatus, type StoredChange } from "~/usr/lib/runtime/filesystem";
import type { SystemEvent } from "~/usr/lib/runtime/kernel";
import type {
  FileClient,
  Frame,
  PickerDriver,
  PickerView,
  Platform,
  WindowDriver,
} from "~/usr/lib/runtime/ports";
import type { Storage } from "~/usr/lib/runtime/storage";
import { createLoader } from "~/boot/loader";
import { powerOn } from "~/boot/machine";
import type { BootLog } from "~/boot/types";

export type MachineParts = Pick<Platform, "invoke" | "report" | "failed"> &
  Readonly<{
    root: string;
    status: FsStatus;
    storage: Storage;
    log: BootLog;
    fetchBytes: (url: string) => Promise<Uint8Array>;
  }>;

function pageDriver(storage: Storage, display: Promise<Display>) {
  function picker(port: MessagePort) {
    const channel = link<PickerDriver>(port);

    channel.expose<PickerView>({
      async open(request) {
        const screen = await display;

        return screen.pick(request, async (query, limit) => channel.call("filter", query, limit));
      },
    });
  }

  function editor(port: MessagePort) {
    link(port).expose<WindowDriver>({
      async open(pid, parameters) {
        const screen = await display;

        await screen.showEditor(pid, parameters);
      },
    });
  }

  const drivers = new Map<string, (port: MessagePort) => void>([
    ["picker", picker],
    [
      "storage",
      (port) => {
        link(port).expose(storage);
      },
    ],
  ]);

  return (name: string) => {
    const { port1, port2 } = new MessageChannel();

    (drivers.get(name) ?? editor)(port1);

    return port2;
  };
}

declare const runtimeFingerprint: Fingerprint;

async function readRuntime(root: string, fetchBytes: MachineParts["fetchBytes"]) {
  const bytes = await checked(await fetchBytes(`${root}/_runtime.json`), runtimeFingerprint);

  return runtimeSchema.parse(JSON.parse(decode(bytes)));
}

export async function startMachine(parts: MachineParts) {
  const { root, fetchBytes, status } = parts;
  const runtime = await readRuntime(root, fetchBytes);
  const display = Promise.withResolvers<Display>();
  const listeners = new Set<(event: SystemEvent) => void>();
  let frame: Frame | undefined;
  const connection: { client?: Link<FileClient> } = {};

  const files = remoteFiles(() => {
    if (!connection.client) {
      throw new Error("UNAVAILABLE");
    }

    return connection.client;
  }, status);

  const transcripts = Promise.withResolvers<Awaited<ReturnType<typeof createTranscripts>>>();

  const machine = await powerOn(runtime.plan, {
    driver: pageDriver(parts.storage, display.promise),
    terminal(pid, window, port) {
      void (async () => {
        const [screen, transcript] = await Promise.all([display.promise, transcripts.promise]);

        await screen.showTerminal(pid, port, transcript(window));
      })();
    },
    invoke: parts.invoke,
    report: parts.report,
    failed: parts.failed,
    output: parts.report,
    load: createLoader(runtime.archive, {
      read: async ({ sha256 }) => fetchBytes(`${root}/_modules/${sha256}`),
      report: parts.log.artifact,
      file: async (path) => files.fs.read(path),
    }),
    open(name, port, failed) {
      const worker = new Worker(`${root}/_hosts/${runtime.host}.js`, {
        type: "module",
        name,
      });

      worker.addEventListener("error", failed);
      worker.postMessage(port, [port]);

      return () => {
        worker.terminate();
      };
    },
    schedule(run, delay) {
      const timer = setTimeout(run, delay);

      return () => {
        clearTimeout(timer);
      };
    },
    changed(event, next) {
      frame = next;
      files.update(next.storage);

      for (const listener of listeners) {
        listener(event);
      }
    },
  });

  transcripts.resolve(await createTranscripts(machine.kernel));
  const first = await machine.kernel.call("snapshot");
  const connected = link<FileClient>(await machine.kernel.call("files"));

  connection.client = connected;
  files.update(first.storage);

  const system: System = {
    snapshot: () => (frame ?? first).state,
    subscribe(listener) {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };

  const compositor = await createCompositor(machine.kernel, system, files.fs);

  return {
    system,
    compositor,
    windows: compositor.windows,
    plan: runtime.plan,
    commands: async () => machine.kernel.call("commands"),
    fs: files.fs,
    attach: display.resolve,
    log: async () => machine.kernel.call("log", parts.log.lines()),
    changes: async () => connected.call("changes"),
    reset: (expected: ReadonlyArray<StoredChange>, ignored: string) =>
      connected.call("reset", expected, ignored),
    async shutdown() {
      connected.close();
      await machine.shutdown();
    },
  };
}
