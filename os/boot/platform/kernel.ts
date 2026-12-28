import * as z from "zod/mini";
import { type Host, createPlatform } from "~/boot/platform/platform";

const call = z.custom<(...values: ReadonlyArray<unknown>) => Promise<unknown>>(
  (value) => typeof value === "function",
);
const boot = z.object({ start: call, shutdown: call, deliver: call });
const exported = z.object({ boot, kernel: z.object({ run: call }) });
const image = z.object({
  start: z.custom<(imports: unknown) => Promise<unknown>>((value) => typeof value === "function"),
});

export interface Plan {
  profile: string;
  policy: string;
  roles: ReadonlyArray<{ service: string; version: string; pin: string }>;
  choices: ReadonlyArray<{
    role: { service: string; version: string; pin: string };
    artifact: string;
  }>;
  seeds: ReadonlyArray<Uint8Array>;
}

export async function startKernel(host: Host, module: unknown) {
  const imports = { "os:platform/platform": createPlatform(host) };
  const root = exported.parse(await image.parse(module).start(imports));
  const { bundles, catalog, policy, profile } = host.settings;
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
    return serial(async () => {
      while (z.boolean().parse(await root.kernel.run(budget))) {
        await Promise.resolve();
      }
    });
  }

  return {
    start: async (plan: Plan) =>
      serial(async () =>
        z.string().parse(await root.boot.start(bundles, catalog, plan, policy, profile)),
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
