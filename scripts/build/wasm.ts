import { spawn, type SpawnOptions } from "node:child_process";
import { once } from "node:events";
import { glob, mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import paths from "node:path";
import { componentNew } from "@bytecodealliance/jco-transpile/wasm-tools";
import { componentize } from "componentize-qjs";
import { transform } from "esbuild";
import * as z from "zod/mini";

const target = "wasm32-unknown-unknown";
const plan = z.object({ boot: z.string(), kernel: z.string() });

const examples = "docs/examples";
const system = "os/srv/modules/os";
const separator = "\u{1F}";
const transpile = [
  "run",
  "--quiet",
  "--locked",
  "--release",
  "-p",
  "os-transpile",
  "--example",
  "transpile",
  "--",
];

async function run(command: string, parameters: ReadonlyArray<string>, options: SpawnOptions = {}) {
  const child = spawn(command, parameters, { stdio: "inherit", ...options });

  await once(child, "exit");

  if (child.exitCode !== 0) {
    throw new Error(`${command} ${parameters.join(" ")} exited with ${String(child.exitCode)}`);
  }
}

export async function oscli(folder: string, ...words: ReadonlyArray<string>) {
  await run("oscli", words, { cwd: folder });
}

export async function exampleManifests() {
  return Array.fromAsync(glob(`${examples}/*/*/manifest.toml`));
}

async function buildExample(manifest: string) {
  const folder = paths.dirname(manifest);
  const kind = paths.basename(paths.dirname(folder));
  const source = await readFile(`${folder}/src/${kind}.ts`, "utf8");
  const { code } = await transform(source, { loader: "ts", format: "esm" });

  await oscli(folder, "sync");

  const { component } = await componentize({
    jsSource: code,
    witPath: `${folder}/modules/wit`,
    world: "oscli:app/module",
    stubWasi: true,
    optSize: true,
    sync: true,
  });

  await writeFile(`${folder}/modules/package.wasm`, component);
  await oscli(folder, "pack", "modules/package.wasm");
}

async function buildTranspiler() {
  const registry = process.env["CARGO_HOME"] ?? `${homedir()}/.cargo`;
  const flags = [
    `--remap-path-prefix=${registry}=/cargo`,
    `--remap-path-prefix=${process.cwd()}=/src`,
  ];

  await run("cargo", ["build", "--locked", "--target", target, "--release", "-p", "os-transpile"], {
    env: { ...process.env, CARGO_ENCODED_RUSTFLAGS: flags.join(separator) },
  });

  const output = `${process.env["CARGO_TARGET_DIR"] ?? "target"}/${target}/release`;
  const component = await componentNew(await readFile(`${output}/os_transpile.wasm`));

  await mkdir("tools/transpile/build", { recursive: true });
  await writeFile("tools/transpile/build/package.wasm", component);
  await transpiled("tools/transpile/build/package.wasm", "tools/transpile/build/index.js");
}

async function transpiled(component: string, image: string) {
  await run("cargo", [...transpile, component, image]);
}

async function images() {
  const { boot, kernel } = plan.parse(JSON.parse(await readFile(`${system}/plan.json`, "utf8")));

  await mkdir("build/images", { recursive: true });
  await Promise.all(
    [boot, kernel].map(async (name) =>
      transpiled(`${system}/modules/${name}.wasm`, `build/images/${name}.js`),
    ),
  );
}

async function installToolchain() {
  await run("cargo", ["--version"]);
}

async function buildWasm() {
  const manifests = await exampleManifests();

  await installToolchain();
  await Promise.all([
    buildTranspiler(),
    images(),
    ...manifests.map(async (manifest) => buildExample(manifest)),
  ]);
}

if (import.meta.main) {
  await buildWasm();
}
