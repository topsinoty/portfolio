import type { Installed, Inputs } from "@scripts/types";
import { Worker, MessagePort as NodePort } from "node:worker_threads";
import { readOnly } from "@scripts/storage";
import { Loader } from "~/boot/loader";
import { powerOn } from "~/boot/machine";
import { drivers } from "~/boot/drivers";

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
  const { storage } = readOnly(input);

  const { load } = new Loader(system.archive, {
    read({ label }) {
      const record = system.records.get(label);

      if (!record) {
        throw new Error("NOT_FOUND");
      }

      return Promise.resolve(record);
    },
    report: (_file, read) => read(),
    file: () => Promise.reject(new Error("UNAVAILABLE")),
  });

  return powerOn(system.plan, {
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
    journal: () => undefined,
    failed: (message) => {
      input.write(message);
    },
    report: () => undefined,
    terminal() {
      throw new Error("UNAVAILABLE");
    },
    driver: drivers({ storage }),
  });
}
