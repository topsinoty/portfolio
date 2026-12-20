import { Worker, MessagePort as NodePort } from "node:worker_threads";
import { link, type Files } from "../../packages/core/src/index.ts";
import { memoryBase } from "../../packages/fs/src/index.ts";
import type { Storage, Volume } from "../../os/usr/lib/runtime/storage.ts";
import { createLoader } from "../../os/boot/loader.ts";
import { powerOn } from "../../os/boot/machine.ts";
import { deliverySchema } from "../../os/usr/lib/site/contract.ts";
import type { installation } from "./installation.ts";

type Installed = Awaited<ReturnType<typeof installation>>;
type Inputs = Pick<Volume, "manifest" | "options"> &
  Readonly<{
    os: Files;
    write(text: string): void;
    deliver(files: Files): void;
    staged(): Promise<Files>;
  }>;

function open(name: string, port: MessagePort, failed: () => void) {
  if (!(port instanceof NodePort)) {
    throw new TypeError("Expected a Node MessagePort");
  }

  const worker = new Worker(new URL("worker.ts", import.meta.url), { name });

  worker.once("error", failed);
  worker.postMessage(port, [port]);

  return () => {
    void worker.terminate();
  };
}

export async function nodeHost(system: Installed, input: Inputs) {
  const base = memoryBase(input.os);
  const { manifest, options } = input;

  const status: Volume["status"] = {
    backend: "node",
    revision: 0,
    readOnly: true,
  };

  const storage: Storage = {
    mount: () => ({
      manifest,
      options,
      status,
      index: base.index,
      changes: [],
    }),
    read: (path) => base.read(path),
    save() {
      throw new Error("READ_ONLY");
    },
    staged: () => input.staged(),
  };

  const load = createLoader(system.archive, {
    read({ sha256 }) {
      const record = system.records.get(sha256);

      if (!record) {
        throw new Error("NOT_FOUND");
      }

      return Promise.resolve(record);
    },
    report: (_file, read) => read(),
  });

  return powerOn(system.plan, status, {
    open,
    load,
    schedule(run, delay) {
      const timer = setTimeout(run, delay);

      return () => {
        clearTimeout(timer);
      };
    },
    output: (text) => {
      input.write(text);
    },
    changed: () => undefined,
    failed: (message) => {
      input.write(message);
    },
    report: () => undefined,
    driver(name) {
      if (name !== "storage") {
        throw new Error("UNAVAILABLE");
      }

      const { port1, port2 } = new MessageChannel();

      link(port1).expose(storage);

      return port2;
    },
    invoke(name, method, parameters): unknown {
      if (name === "site@1" && method === "target") {
        return {
          base: options.base,
          features: options.features,
          generation: 0,
        };
      }

      if (name === "site@1" && method === "deliver") {
        input.deliver(deliverySchema.parse(parameters).files);

        return "";
      }

      throw new Error("UNAVAILABLE");
    },
  });
}
