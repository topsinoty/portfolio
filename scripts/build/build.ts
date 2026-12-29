import { glob, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import paths from "node:path";
import { build } from "esbuild";
import { parse } from "smol-toml";
import * as z from "zod/mini";
import { derivedPlan } from "@scripts/build/plan";
import { pages } from "@scripts/build/pages";

const named = z.object({ profile: z.string(), policy: z.string() });
const profile = z.object({
  clock: z.object({
    "interrupt-ticks": z.number(),
    "ticks-per-second": z.number(),
    "transition-ticks": z.number(),
  }),
  limits: z.object({
    "memory-bytes": z.number(),
    "outstanding-calls": z.number(),
    threads: z.number(),
  }),
  transport: z.object({ "max-payload-bytes": z.number() }),
});
const system = "/assets/system/";
const entries = {
  "system-entry": "os/boot/display/entry.ts",
  "system/desktop": "os/boot/display/desktop.ts",
  "system/kernel": "os/boot/host/kernel.ts",
  "system/domain": "os/boot/host/domain.ts",
};

async function toml(path: string) {
  return parse(await readFile(path, "utf8"));
}

async function bundles() {
  const result = await build({
    entryPoints: entries,
    outdir: "/assets",
    bundle: true,
    format: "esm",
    target: "es2023",
    platform: "browser",
    write: false,
    minify: true,
    legalComments: "inline",
    charset: "utf8",
    logLevel: "silent",
  });

  return result.outputFiles.map((file): [string, Uint8Array] => [file.path, file.contents]);
}

function json(value: unknown) {
  return new TextEncoder().encode(JSON.stringify(value));
}

async function boot() {
  const { kernel, application, seeds: names, roles, choices } = await derivedPlan();
  const { profile: declared, policy } = named.parse(await toml("os/etc/plan.toml"));
  const image = `images/${kernel}.js`;
  const { clock, limits, transport } = profile.parse(await toml("os/etc/profile.toml"));
  const bounds = {
    interruptTicks: clock["interrupt-ticks"],
    limits: {
      memoryBytes: limits["memory-bytes"],
      outstandingCalls: limits["outstanding-calls"],
      threads: limits.threads,
    },
    maxPayloadBytes: transport["max-payload-bytes"],
    ticksPerSecond: clock["ticks-per-second"],
    transitionTicks: clock["transition-ticks"],
  };
  const seeds = names.map((seed) => `seeds/${seed}.wasm`);

  return [
    [
      `${system}system.json`,
      json({ bounds, kernel: image, plan: { profile: declared, policy, roles, choices, seeds } }),
    ],
    [`${system}${image}`, await readFile(`build/modules/${kernel}/index.js`)],
    [`${system}profile.toml`, await readFile("os/etc/profile.toml")],
    [`${system}policy.json`, await readFile("os/etc/policy.json")],
    [`${system}desktop.json`, json({ application })],
    ...(await Promise.all(
      names.map(async (seed): Promise<[string, Uint8Array]> => [
        `${system}seeds/${seed}.wasm`,
        await readFile(`build/modules/${seed}/artifact.wasm`),
      ]),
    )),
  ] satisfies Array<[string, Uint8Array]>;
}

async function contracts() {
  const found = await Array.fromAsync(
    glob("os/share/contracts/{{catalog,names}.json,{bundles,smithy,wit/deps}/*}"),
  );
  const read = found.map(async (path): Promise<[string, Uint8Array]> => [
    `${system}${path.slice("os/share/".length)}`,
    await readFile(path),
  ]);

  return Promise.all(read);
}

const files = new Map([
  ...(await pages(process.env["SITE_ORIGIN"] ?? "http://127.0.0.1:4390")),
  ...(await bundles()),
  ...(await boot()),
  ...(await contracts()),
  [`${system}boot.js`, await readFile("modules/boot/build/index.js")],
  [`${system}transpile.js`, await readFile("tools/transpile/build/index.js")],
]);

await rm("dist", { recursive: true, force: true });

for (const [name, bytes] of files) {
  const file = paths.join("dist", name);

  await mkdir(paths.dirname(file), { recursive: true });
  await writeFile(file, bytes);
}

process.stdout.write(`Built dist with ${String(files.size)} files\n`);
