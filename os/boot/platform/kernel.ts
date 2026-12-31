import * as z from "zod/mini";
import { decodeOutcome, encodeArguments, operations, script } from "~/boot/platform/calls";
import { type Host, createPlatform } from "~/boot/platform/platform";

const call = z.custom<(...values: ReadonlyArray<unknown>) => Promise<unknown>>(
  (value) => typeof value === "function",
);
const exported = z.object({ program: z.object({ run: call }) });
const ran = z.object({ code: z.number(), text: z.string() });
const kernels = z.object({ kernel: z.record(z.string(), call) });
const driven = z.object({ run: call, deliver: call, halt: call });
const refusal = z.object({ payload: z.unknown() });
const image = z.object({
  start: z.custom<(imports: unknown) => Promise<unknown>>((value) => typeof value === "function"),
});

function linked(service: z.infer<typeof kernels>["kernel"]) {
  const wrapped = Object.entries(service).map(([name, operation]) => {
    const forward = async (...values: ReadonlyArray<unknown>) => {
      try {
        return { tag: "ok", val: await operation(...values) };
      } catch (error) {
        const refused = refusal.safeParse(error);

        if (!refused.success) {
          throw error;
        }

        return { tag: "err", val: refused.data.payload };
      }
    };

    return [name, forward] satisfies [string, unknown];
  });

  return Object.fromEntries(wrapped);
}

function facility(host: Host, service: string) {
  const found = Object.values(host.bundles).find((bundle) => bundle.service === service);
  const serve = host.facilities[service];

  if (!found || !serve) {
    throw new Error(`The host does not offer ${service}`);
  }

  const model = { shapes: found.shapes, names: host.names };
  const methods = operations(model).map((id) => {
    const method = async (...values: ReadonlyArray<unknown>) => {
      const operation = id.slice(id.indexOf("#") + 1);

      return decodeOutcome(model, id, await serve(operation, encodeArguments(model, id, values)));
    };

    return [script(model, id), method] satisfies [string, unknown];
  });

  return Object.fromEntries(methods);
}

export async function startKernel(host: Host, bootloader: unknown) {
  const platform = { "os:platform/platform": createPlatform(host) };
  const { kernel } = kernels.parse(await image.parse(host.kernel).start(platform));
  const imports = {
    "os:kernel/kernel": linked(kernel),
    "os:network/network": facility(host, "os.network#Network"),
  };
  const control = driven.parse(kernel);
  const root = exported.parse(await image.parse(bootloader).start(imports));
  const lane = { last: Promise.resolve() };

  async function serial<T>(act: () => Promise<T>) {
    const previous = lane.last;
    const done = Promise.withResolvers<undefined>();

    lane.last = done.promise;
    await previous;
    try {
      return await act();
    } finally {
      done.resolve(undefined);
    }
  }

  return {
    boot: async (command: ReadonlyArray<string>) =>
      serial(async () => ran.parse(await root.program.run(command))),
    run: async (budget: bigint) =>
      serial(async () => ({ more: z.boolean().parse(await control.run(budget)) })),
    deliver: async (service: string, operation: string, input: Record<string, unknown>) =>
      serial(async () => {
        const payload = new TextEncoder().encode(JSON.stringify(input));

        await control.deliver(operation, payload, service);
      }),
    halt: async (epoch: string) =>
      serial(async () => {
        await control.halt(epoch);
      }),
  };
}
