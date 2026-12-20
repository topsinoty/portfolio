import { runtimeSchema } from "./schema.ts";
import { decode, link, type Link } from "../../packages/core/src/index.ts";
import type { Desktop, System } from "../../packages/desktop/src/index.ts";
import { remoteFiles, type FsStatus } from "../../packages/fs/src/index.ts";
import type { SystemEvent } from "../../packages/kernel/src/index.ts";
import type {
  FileClient,
  Frame,
  Platform,
  TerminalDriver,
  WindowDriver,
} from "../usr/lib/runtime/ports.ts";
import type { Storage } from "../usr/lib/runtime/storage.ts";
import { createLoader } from "./loader.ts";
import { powerOn } from "./machine.ts";

export type MachineParts = Pick<Platform, "invoke" | "report" | "failed"> &
  Readonly<{
    root: string;
    status: FsStatus;
    storage: Storage;
    fetchBytes: (url: string) => Promise<Uint8Array>;
  }>;

function pageDriver(storage: Storage, desktop: Promise<Desktop>) {
  async function shown() {
    return desktop;
  }

  return (name: string) => {
    const { port1, port2 } = new MessageChannel();
    const page = link(port1);

    switch (name) {
      case "storage": {
        page.expose(storage);

        break;
      }

      case "terminal": {
        page.expose<TerminalDriver>({
          async open(pid, port) {
            const screen = await shown();

            screen.showTerminal(pid, port);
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

async function readRuntime(root: string, fetchBytes: MachineParts["fetchBytes"]) {
  const bytes = await fetchBytes(`${root}/_runtime.json`);

  return runtimeSchema.parse(JSON.parse(decode(bytes)));
}

export async function startMachine(parts: MachineParts) {
  const { root, fetchBytes, status } = parts;
  const runtime = await readRuntime(root, fetchBytes);
  const desktop = Promise.withResolvers<Desktop>();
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
    driver: pageDriver(parts.storage, desktop.promise),
    invoke: parts.invoke,
    report: parts.report,
    failed: parts.failed,
    output: parts.report,
    load: createLoader(runtime.archive, {
      read: async ({ sha256 }) => fetchBytes(`${root}/_modules/${sha256}`),
      report: async (_file, read) => read(),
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
    spawn: async (name, parameters) => machine.kernel.call("spawn", name, parameters),
    kill: async (pid) => machine.kernel.call("kill", pid),
    snapshot: () => (frame ?? first).state,
    subscribe(listener) {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };

  return {
    system,
    plan: runtime.plan,
    fs: files.fs,
    attach: desktop.resolve,
    changes: async () => connected.call("changes"),
    async shutdown() {
      connected.close();
      await machine.shutdown();
    },
  };
}
