import { spawn, type SpawnOptions } from "node:child_process";
import { once } from "node:events";
import { glob, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import paths from "node:path";
import { componentize } from "@bytecodealliance/componentize-js";
import { componentEmbed, componentNew } from "@bytecodealliance/jco-transpile/wasm-tools";
import { transform } from "esbuild";
import { parse } from "smol-toml";
import * as z from "zod/mini";

const target = "wasm32-unknown-unknown";
const chosen = z.object({ kernel: z.string() });
const names = z.array(z.string());
const declared = z.object({ libraries: z._default(names, []) });

const examples = "docs/examples";
const modules = "build/modules";
const witPath = paths.resolve("os/share/contracts/wit");
const library = `${modules}/libauthpol/package.wasm`;
const layerOffset = 6;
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

export async function pack(component: string, manifest: string, artifact: string) {
  await run("go", ["run", "./tools/pack", component, manifest, artifact]);
}

export async function exampleManifests() {
  return Array.fromAsync(glob(`${examples}/*/*/manifest.toml`));
}

async function buildExample(manifest: string) {
  const folder = paths.dirname(manifest);
  const kind = paths.basename(paths.dirname(folder));
  const scratch = await mkdtemp(paths.join(tmpdir(), "service-"));

  try {
    const source = await readFile(`${folder}/${kind}.ts`, "utf8");
    const { code } = await transform(source, { loader: "ts", format: "esm" });

    await writeFile(`${scratch}/${kind}.js`, code);

    const { component } = await componentize({
      sourcePath: `${scratch}/${kind}.js`,
      witPath,
      worldName: `module:worlds/${kind}-${paths.basename(folder)}`,
      disableFeatures: ["stdio", "random", "clocks", "http", "fetch-event"],
    });

    await mkdir(`${folder}/build`, { recursive: true });
    await writeFile(`${folder}/build/package.wasm`, component);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }

  await pack(`${folder}/build/package.wasm`, manifest, `${folder}/build/artifact.wasm`);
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

async function compose(name: string, wasm: string, output: string, declaration: string) {
  const { libraries } = declared.parse(parse(await readFile(declaration, "utf8")));
  const binary = await readFile(wasm);
  const world = `module:worlds/${name}`;
  const isCore = binary.readUInt16LE(layerOffset) === 0;
  const component = isCore
    ? await componentNew(await componentEmbed({ binary, witPath, world }))
    : binary;

  await writeFile(output, component);

  if (libraries.length > 0) {
    await run("wac", ["plug", output, "--plug", library, "-o", output]);
  }
}

async function buildBoot() {
  const build = "modules/boot/build";

  await mkdir(build, { recursive: true });
  await run("tinygo", [
    "build",
    "-target=wasm-unknown",
    "-gc=conservative",
    "-no-debug",
    "-opt=z",
    "-o",
    `${build}/core.wasm`,
    "./modules/boot",
  ]);

  await compose("boot", `${build}/core.wasm`, `${build}/package.wasm`, "modules/boot/world.toml");
  await transpiled(`${build}/package.wasm`, `${build}/index.js`);
}

async function composeModule(declaration: string) {
  const folder = paths.dirname(declaration);

  await compose(
    paths.basename(folder),
    `${folder}/module.wasm`,
    `${folder}/package.wasm`,
    declaration,
  );
}

async function buildModule(manifest: string) {
  const folder = paths.dirname(manifest);

  await composeModule(manifest);
  await pack(`${folder}/package.wasm`, manifest, `${folder}/artifact.wasm`);
}

async function kernelImage() {
  const { kernel } = chosen.parse(parse(await readFile("os/etc/plan.toml", "utf8")));

  await composeModule(`${modules}/${kernel}/world.toml`);
  await transpiled(`${modules}/${kernel}/package.wasm`, `${modules}/${kernel}/index.js`);
}

async function buildWasm() {
  const manifests = await exampleManifests();
  const fetched = await Array.fromAsync(glob(`${modules}/*/manifest.toml`));

  await composeModule(`${modules}/libauthpol/world.toml`);
  await Promise.all([
    buildTranspiler(),
    buildBoot(),
    kernelImage(),
    ...fetched.map(async (manifest) => buildModule(manifest)),
    ...manifests.map(async (manifest) => buildExample(manifest)),
  ]);
}

if (import.meta.main) {
  await buildWasm();
}
