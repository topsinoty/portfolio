import { glob, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import paths from "node:path";
import { build } from "esbuild";
import { parse } from "smol-toml";
import * as z from "zod/mini";
import { pages } from "@scripts/build/pages";

const plan = z.object({
  boot: z.string(),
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
    boot: loader,
    kernel,
    application,
    seeds,
    init,
    arguments: given,
  } = plan.parse(JSON.parse(await readFile("os/srv/modules/os/plan.json", "utf8")));
  const image = `images/${kernel}.js`;
  const { id, clock, limits, transport } = profile.parse(
    await toml("os/srv/modules/os/profile.toml"),
  );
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
  const started = { seeds: seeds.map((seed) => `modules/${seed}.wasm`), init, arguments: given };

  return [
    [`${system}system.json`, json({ bounds, kernel: image, profile: id, plan: started })],
    [`${system}${image}`, await readFile(`build/images/${kernel}.js`)],
    [`${system}boot.js`, await readFile(`build/images/${loader}.js`)],
    [`${system}desktop.json`, json({ application })],
  ] satisfies Array<[string, Uint8Array]>;
}

async function served(folder: string, at: string) {
  const found = await Array.fromAsync(glob(`${folder}/**/*`, { withFileTypes: true }));

  return Promise.all(
    found
      .filter((entry) => entry.isFile())
      .map(async (entry): Promise<[string, Uint8Array]> => {
        const path = paths.join(entry.parentPath, entry.name);

        return [`${at}${paths.relative(folder, path)}`, await readFile(path)];
      }),
  );
}

const files = new Map([
  ...(await pages(process.env["SITE_ORIGIN"] ?? "http://127.0.0.1:4390")),
  ...(await bundles()),
  ...(await served("os/srv/modules/os", system)),
  ...(await served("os/boot/site", "/assets/host/")),
  ...(await boot()),
  [`${system}transpile.js`, await readFile("tools/transpile/build/index.js")],
]);

await rm("dist", { recursive: true, force: true });

for (const [name, bytes] of files) {
  const file = paths.join("dist", name);

  await mkdir(paths.dirname(file), { recursive: true });
  await writeFile(file, bytes);
}

process.stdout.write(`Built dist with ${String(files.size)} files\n`);
