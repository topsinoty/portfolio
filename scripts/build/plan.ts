import { readFile, writeFile } from "node:fs/promises";
import { parse } from "smol-toml";
import * as z from "zod/mini";
import { contracts } from "~/boot/platform/contracts";
import { startKernel } from "~/boot/platform/kernel";

const choice = z.object({ role: z.string(), artifact: z.string() });
const written = z.object({
  kernel: z.string(),
  choices: z.array(choice),
  seeds: z.array(z.string()),
});
const bounds = {
  interruptTicks: 1n,
  limits: { memoryBytes: 1n, outstandingCalls: 1n, threads: 1n },
  maxPayloadBytes: 1n,
  ticksPerSecond: 1n,
  transitionTicks: 1n,
};

async function bytes(path: string) {
  return new Uint8Array(await readFile(path));
}

function refuse(): never {
  throw new Error("Deriving a plan starts nothing");
}

async function image(path: string): Promise<unknown> {
  return import(new URL(`../../${path}`, import.meta.url).href);
}

export async function derivedPlan() {
  const source = await bytes("os/etc/plan.toml");
  const chosen = written.parse(parse(new TextDecoder().decode(source)));
  const { releases, ...typed } = await contracts(async (path) =>
    bytes(`os/share/contracts/${path}`),
  );
  const host = {
    profile: "",
    kernel: await image(`modules/${chosen.kernel}/build/index.js`),
    settings: {
      profile: await bytes("os/etc/profile.toml"),
      policy: { id: "", approve: [], facilities: [] },
      releases,
    },
    bounds,
    ...typed,
    facilities: {},
    transpile: refuse,
    spawn: refuse,
  };
  const system = await startKernel(host, await image("modules/boot/build/index.js"));
  const seeds = await Promise.all(
    chosen.seeds.map(async (seed) => bytes(`modules/${seed}/build/artifact.wasm`)),
  );
  const { policy, ...pinned } = await system.derive(source, seeds);

  await writeFile("os/etc/policy.json", `${JSON.stringify(policy, undefined, 2)}\n`);

  const opened = chosen.choices.find(({ role }) => role === "os.application#Application");

  return { ...chosen, ...pinned, application: opened?.artifact };
}

if (import.meta.main) {
  await derivedPlan();
}
