import { runtimeSchema } from "~/boot/schema";
import {
  checked,
  decode,
  type Fingerprint,
  type Link,
  type Observed,
} from "~/usr/lib/runtime/core";
import { link } from "~/usr/lib/runtime/core/port";
import { mirror } from "~/usr/lib/runtime/core/mirror";
import type { Desk } from "@packages/wm";
import { remoteWindows } from "~/boot/windows";
import type { Display, System } from "~/boot/display/types";
import { remoteFiles, type FsStatus, type StoredChange } from "~/usr/lib/runtime/filesystem";
import type { SystemEvent } from "~/usr/lib/runtime/kernel";
import type {
  FileClient,
  Frame,
  PickerDriver,
  PickerView,
  Platform,
  TerminalDriver,
  WindowDriver,
  WindowServer,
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

type WindowLink = Readonly<{ server: Link<WindowServer>; desk: Promise<Observed<Desk>> }>;

function pageDriver(
  storage: Storage,
  display: Promise<Display>,
  windows: (found: WindowLink) => void,
) {
  async function shown() {
    return display;
  }

  return (name: string) => {
    const { port1, port2 } = new MessageChannel();

    if (name === "picker") {
      const picker = link<PickerDriver>(port1);

      picker.expose<PickerView>({
        async open(request) {
          const screen = await shown();

          return screen.pick(request, async (query, limit) => picker.call("filter", query, limit));
        },
      });

      return port2;
    }

    const page = link<WindowServer>(port1);

    switch (name) {
      case "storage": {
        page.expose(storage);

        break;
      }

      case "display": {
        windows({
          server: page,
          desk: mirror<Desk>(page),
        });

        break;
      }

      case "terminal": {
        page.expose<TerminalDriver>({
          async open(pid, port) {
            const screen = await shown();

            await screen.showTerminal(pid, port);
          },
        });

        break;
      }

      default: {
        page.expose<WindowDriver>({
          async open(pid, parameters) {
            const screen = await shown();

            await screen.showWindow(name, pid, parameters);
          },
        });
      }
    }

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
  const windowLink = Promise.withResolvers<WindowLink>();
  const listeners = new Set<(event: SystemEvent) => void>();
  let frame: Frame | undefined;
  const connection: { client?: Link<FileClient> } = {};

  const files = remoteFiles(() => {
    if (!connection.client) {
      throw new Error("UNAVAILABLE");
    }

    return connection.client;
  }, status);

  const machine = await powerOn(runtime.plan, status, {
    driver: pageDriver(parts.storage, display.promise, windowLink.resolve),
    invoke: parts.invoke,
    report: parts.report,
    failed: parts.failed,
    output: parts.report,
    load: createLoader(runtime.archive, {
      read: async ({ sha256 }) => fetchBytes(`${root}/_modules/${sha256}`),
      file: async (path) => files.fs.read(path),
      report: parts.log.artifact,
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

  const { server, desk } = await windowLink.promise;
  const windows = remoteWindows(server, await desk);

  return {
    system,
    windows,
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
