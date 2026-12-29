import * as z from "zod/mini";
import { type Host, createPlatform } from "~/boot/platform/platform";
import { Choices, type Plan, Policy } from "@contracts/boot";
import { Contracts } from "@contracts/types";

const call = z.custom<(...values: ReadonlyArray<unknown>) => Promise<unknown>>(
  (value) => typeof value === "function",
);
const boot = z.object({ start: call, shutdown: call, deliver: call, run: call, derive: call });
const derived = z.object({ roles: Contracts, choices: Choices, policy: Policy });
const exported = z.object({ boot });
const operations = z.record(z.string(), call);
const kernels = z.object({ kernel: operations, process: operations });
const refusal = z.object({ payload: z.unknown() });
const image = z.object({
  start: z.custom<(imports: unknown) => Promise<unknown>>((value) => typeof value === "function"),
});

function linked(service: z.infer<typeof operations>) {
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

export async function startKernel(host: Host, module: unknown) {
  type Requested = Omit<z.infer<typeof Plan>, "seeds"> & { seeds: ReadonlyArray<Uint8Array> };

  const platform = { "os:platform/platform": createPlatform(host) };
  const kernel = kernels.parse(await image.parse(host.kernel).start(platform));
  const imports = {
    ...platform,
    "os:kernel/kernel": linked(kernel.kernel),
    "os:process/process": linked(kernel.process),
  };
  const root = exported.parse(await image.parse(module).start(imports));
  const { settings } = host;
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

  async function run(budget: bigint) {
    return serial(async () => ({ more: z.boolean().parse(await root.boot.run(budget)) }));
  }

  return {
    start: async (requested: Requested) =>
      serial(async () =>
        z
          .string()
          .parse(
            await root.boot.start(requested, settings.policy, settings.profile, settings.releases),
          ),
      ),
    derive: async (source: Uint8Array, seeds: ReadonlyArray<Uint8Array>) =>
      serial(async () =>
        derived.parse(await root.boot.derive(settings.profile, settings.releases, seeds, source)),
      ),
    shutdown: async (epoch: string) =>
      serial(async () => {
        await root.boot.shutdown(epoch);
      }),
    deliver: async (operation: string, input: Record<string, unknown>) =>
      serial(async () => {
        const encoded = new TextEncoder().encode(JSON.stringify(input));
        const output = z.instanceof(Uint8Array).parse(await root.boot.deliver(encoded, operation));

        return z.unknown().parse(JSON.parse(new TextDecoder().decode(output)));
      }),
    run,
  };
}
