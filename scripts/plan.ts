import { readFile, writeFile } from "node:fs/promises";
import { parse } from "smol-toml";
import * as z from "zod/mini";
import { contracts } from "~/boot/platform/contracts";
import { startKernel } from "~/boot/platform/kernel";
import { logger } from "@scripts/core";

const written = z.object({ kernel: z.string(), terminal: z.string(), seeds: z.array(z.string()) });
const reviewed = "os/etc/policy.json";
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
  return import(new URL(`../${path}`, import.meta.url).href);
}

async function derive() {
  const source = await bytes("os/etc/plan.toml");
  const chosen = written.parse(parse(new TextDecoder().decode(source)));
  const { trusted, ...typed } = await contracts(async (path) =>
    bytes(`os/share/contracts/${path}`),
  );
  const host = {
    profile: "",
    kernel: await image(`modules/${chosen.kernel}/build/index.js`),
    settings: { profile: await bytes("os/etc/profile.toml"), policy: new Uint8Array(), ...trusted },
    bounds,
    ...typed,
    facilities: {},
    transpile: refuse,
    spawn: refuse,
  };
  const system = await startKernel(host, await image("modules/bootloader/build/index.js"));
  const seeds = await Promise.all(
    chosen.seeds.map(async (seed) => bytes(`modules/${seed}/build/artifact.wasm`)),
  );
  const { policy, ...pinned } = await system.derive(source, seeds);

  return { ...chosen, ...pinned, policy: new TextDecoder().decode(policy) };
}

export async function derivedPlan() {
  const { policy, ...plan } = await derive();

  if (policy !== (await readFile(reviewed, "utf8"))) {
    throw new Error(
      `${reviewed} differs from the seeds' manifests. Run pnpm policy and review it.`,
    );
  }

  return plan;
}

if (import.meta.main) {
  const { policy } = await derive();

  await writeFile(reviewed, policy);
  logger.info("Derived", reviewed);
}
