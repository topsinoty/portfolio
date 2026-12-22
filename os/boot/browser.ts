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
import type { Desktop, System } from "~/boot/desktop/types";
import { remoteFiles, type FsStatus, type StoredChange } from "~/usr/lib/runtime/filesystem";
import type { SystemEvent } from "~/usr/lib/runtime/kernel";
import type {
  FileClient,
  Frame,
  Platform,
  TerminalDriver,
  WindowDriver,
  WindowServer,
} from "~/usr/lib/runtime/ports";
import type { Storage } from "~/usr/lib/runtime/storage";
import { createLoader } from "~/boot/loader";
import { createApps, modules } from "~/boot/apps";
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

type Display = Readonly<{ server: Link<WindowServer>; desk: Promise<Observed<Desk>> }>;

function pageDriver(
  storage: Storage,
  desktop: Promise<Desktop>,
  display: (found: Display) => void,
) {
  async function shown() {
    return desktop;
  }

  return (name: string) => {
    const { port1, port2 } = new MessageChannel();
    const page = link<WindowServer>(port1);

    switch (name) {
      case "storage": {
        page.expose(storage);

        break;
      }

      case "display": {
        display({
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
  const desktop = Promise.withResolvers<Desktop>();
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

  const apps = createApps(runtime.plan, runtime.archive, () => files.fs);
  const released = new Set(runtime.archive.modules.map((item) => item.sha256));

  const machine = await powerOn(runtime.plan, status, {
    driver: pageDriver(parts.storage, desktop.promise, display.resolve),
    invoke: parts.invoke,
    report: parts.report,
    failed: parts.failed,
    output: parts.report,
    load: createLoader(
      runtime.archive,
      {
        read: async ({ sha256 }) =>
          released.has(sha256)
            ? fetchBytes(`${root}/_modules/${sha256}`)
            : files.fs.read(`${modules}/${sha256}`),
        report: parts.log.artifact,
      },
      apps.installed,
    ),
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
  await apps.restore(machine.kernel);

  const system: System = {
    snapshot: () => (frame ?? first).state,
    subscribe(listener) {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };

  const { server, desk } = await display.promise;
  const windows = remoteWindows(server, await desk);

  return {
    system,
    windows,
    plan: runtime.plan,
    packages: {
      root,
      apps,
      archive: runtime.archive,
    },
    fs: files.fs,
    attach: desktop.resolve,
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
