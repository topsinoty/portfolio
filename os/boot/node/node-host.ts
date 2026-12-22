import type { Installed, Inputs } from "~/boot/node/types";
import { Worker, MessagePort as NodePort } from "node:worker_threads";
import { link } from "~/lib/runtime/core/port";
import { readOnly } from "~/boot/node/storage";
import { createLoader } from "~/boot/loader";
import { powerOn } from "~/boot/machine";
import { deliverySchema } from "~/lib/site/contract";
import { implemented } from "~/lib/runtime/distro";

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

type Call = Readonly<{
  input: Inputs;
  parameters: unknown;
}>;

const calls = {
  "site@1.target": ({ input }: Call) => ({
    base: input.options.base,
    features: input.options.features,
    generation: 0,
  }),
  "site@1.deliver"({ input, parameters }: Call) {
    if (!input.deliver) {
      throw new Error("UNAVAILABLE");
    }

    input.deliver(deliverySchema.parse(parameters).files);

    return "";
  },
};

const handlers = new Map(Object.entries(calls));

export const nodeServices = implemented(calls, "platform");

export async function nodeHost(system: Installed, input: Inputs) {
  const { storage } = readOnly(input);

  const load = createLoader(system.archive, {
    read({ sha256 }) {
      const record = system.records.get(sha256);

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
    failed: (message) => {
      input.write(message);
    },
    report: () => undefined,
    terminal() {
      throw new Error("UNAVAILABLE");
    },
    driver(name) {
      if (name !== "storage") {
        throw new Error("UNAVAILABLE");
      }

      const { port1, port2 } = new MessageChannel();

      link(port1).expose(storage);

      return port2;
    },
    invoke(name, method, parameters): unknown {
      const handler = handlers.get(`${name}.${method}`);

      if (!handler) {
        throw new Error("UNAVAILABLE");
      }

      return handler({
        input,
        parameters,
      });
    },
  });
}
