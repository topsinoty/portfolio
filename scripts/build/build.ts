import { glob, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import paths from "node:path";
import { build } from "esbuild";
import { parse } from "smol-toml";
import * as z from "zod/mini";
import { pages } from "@scripts/build/pages";

const written = z.object({
  kernel: z.string(),
  application: z.string(),
  seeds: z.array(z.string()),
  init: z.string(),
  arguments: z.array(z.string()),
});
const profile = z.object({
  id: z.string(),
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
  const {
    kernel,
    application,
    seeds,
    init,
    arguments: given,
  } = written.parse(await toml("os/etc/plan.toml"));
  const image = `images/${kernel}.js`;
  const { id, clock, limits, transport } = profile.parse(await toml("os/etc/profile.toml"));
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
  const plan = { seeds: seeds.map((seed) => `modules/${seed}.wasm`), init, arguments: given };
  const artifacts = await Array.fromAsync(glob("build/modules/*/artifact.wasm"));

  return [
    [`${system}system.json`, json({ bounds, kernel: image, profile: id, plan })],
    [`${system}${image}`, await readFile(`build/modules/${kernel}/index.js`)],
    [`${system}profile.toml`, await readFile("os/share/profile.toml")],
    [`${system}types.smithy`, await readFile("os/share/types.smithy")],
    [`${system}desktop.json`, json({ application })],
    ...(await Promise.all(
      artifacts.map(async (path): Promise<[string, Uint8Array]> => [
        `${system}modules/${paths.basename(paths.dirname(path))}.wasm`,
        await readFile(path),
      ]),
    )),
  ] satisfies Array<[string, Uint8Array]>;
}

async function contracts() {
  const own = await Array.fromAsync(
    glob("os/share/{codec/**/*.json,contracts/**/*.{json,smithy}}"),
  );
  const owners = await Array.fromAsync(glob("build/modules/*/site/contracts/**/*.{json,smithy}"));
  const served = async (path: string, at: string): Promise<[string, Uint8Array]> => [
    `${system}${at}`,
    await readFile(path),
  ];

  return Promise.all([
    ...own.map(async (path) => served(path, path.slice("os/share/".length))),
    ...owners.map(async (path) =>
      served(path, `remotes/${path.slice("build/modules/".length).replace("/site/", "/")}`),
    ),
  ]);
}

const files = new Map([
  ...(await pages(process.env["SITE_ORIGIN"] ?? "http://127.0.0.1:4390")),
  ...(await bundles()),
  ...(await boot()),
  ...(await contracts()),
  [`${system}boot.js`, await readFile("modules/boot/modules/index.js")],
  [`${system}transpile.js`, await readFile("tools/transpile/build/index.js")],
]);

await rm("dist", { recursive: true, force: true });

for (const [name, bytes] of files) {
  const file = paths.join("dist", name);

  await mkdir(paths.dirname(file), { recursive: true });
  await writeFile(file, bytes);
}

process.stdout.write(`Built dist with ${String(files.size)} files\n`);
