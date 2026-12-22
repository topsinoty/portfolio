import type { Installed, Inputs } from "~/boot/node/types";
import { Worker, MessagePort as NodePort } from "node:worker_threads";
import { link } from "~/usr/lib/runtime/core/port";
import { readOnly } from "~/boot/node/storage";
import { createLoader } from "~/boot/loader";
import { powerOn } from "~/boot/machine";
import { deliverySchema } from "~/usr/lib/site/contract";
import { actionRequest } from "~/usr/lib/commands";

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
  const { options, deliver } = input;

  const { volume, storage } = readOnly(input);

  const load = createLoader(
    system.archive,
    {
      read({ sha256 }) {
        const record = system.records.get(sha256);

        if (!record) {
          throw new Error("NOT_FOUND");
        }

        return Promise.resolve(record);
      },
      file: (path) => Promise.reject(new Error(`NOT_FOUND: ${path}`)),
      report: (_file, read) => read(),
    },
    system.plan.programs,
  );

  return powerOn(system.plan, volume, {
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

      if (name === "session@1" && method === "execute") {
        const { name: command } = actionRequest.parse(parameters);

        return {
          code: 1,
          error: `${command} needs the browser system. Open the site, choose Enter system, then type ${command}`,
        };
      }

      if (name === "site@1" && method === "deliver" && deliver) {
        deliver(deliverySchema.parse(parameters).files);

        return "";
      }

      throw new Error("UNAVAILABLE");
    },
  });
}
