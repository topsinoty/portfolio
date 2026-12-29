import { spawn, type SpawnOptions } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { glob, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import paths from "node:path";
import { componentize } from "@bytecodealliance/componentize-js";
import { componentEmbed, componentNew } from "@bytecodealliance/jco-transpile/wasm-tools";
import { transform } from "esbuild";
import { parse } from "smol-toml";
import * as z from "zod/mini";

const target = "wasm32-unknown-unknown";
const members = z.object({ members: z.array(z.string()) });
const workspace = z.object({ workspace: members });
const kinds = z.array(z.string());
const library = z.object({ "crate-type": z.optional(kinds) });
const named = z.object({ name: z.string() });
const crate = z.object({ package: named, lib: z.optional(library) });

const examples = "docs/examples";
const witPath = paths.resolve("os/share/contracts/wit");
const authority = "modules/libauthpol";
const names = z.array(z.string());
const declared = z.object({ libraries: z.optional(names) });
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

async function workspaceMembers() {
  const crates = workspace.parse(parse(await readFile("Cargo.toml", "utf8"))).workspace.members;
  const work = await readFile("go.work", "utf8");
  const lines = work.split("\n").map((line) => line.trim());
  const modules = lines.filter((line) => line.startsWith("./")).map((line) => line.slice(2));

  return [...new Set([...crates, ...modules])];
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

async function buildRust(
  folder: string,
  name: string,
  flags: ReadonlyArray<string>,
  output: string,
) {
  await run("cargo", ["build", "--locked", "--target", target, "--release", "-p", name], {
    env: { ...process.env, CARGO_ENCODED_RUSTFLAGS: flags.join(separator) },
  });

  const compiled = `${output}/${name.replaceAll("-", "_")}.wasm`;

  await finish(folder, await componentNew(await readFile(compiled)));
}

async function buildGo(folder: string) {
  const world = `module:worlds/${paths.basename(folder)}`;
  const core = `${folder}/build/core.wasm`;

  await mkdir(`${folder}/build`, { recursive: true });
  await run("tinygo", [
    "build",
    "-target=wasm-unknown",
    "-gc=conservative",
    "-no-debug",
    "-opt=z",
    "-o",
    core,
    `./${folder}`,
  ]);
  const binary = await readFile(core);
  const component = await componentNew(await componentEmbed({ binary, witPath, world }));

  await finish(folder, (await hasLibraries(folder)) ? await joined(folder, component) : component);
}

async function hasLibraries(folder: string) {
  const name = existsSync(`${folder}/manifest.toml`) ? "manifest.toml" : "world.toml";

  const { libraries } = declared.parse(parse(await readFile(`${folder}/${name}`, "utf8")));

  return Boolean(libraries);
}

async function joined(folder: string, component: Uint8Array) {
  const alone = `${folder}/build/alone.wasm`;
  const whole = `${folder}/build/whole.wasm`;

  await writeFile(alone, component);
  await run("wac", ["plug", alone, "--plug", `${authority}/build/package.wasm`, "-o", whole]);

  return readFile(whole);
}

async function finish(folder: string, component: Uint8Array) {
  const isService = existsSync(`${folder}/manifest.toml`);

  await mkdir(`${folder}/build`, { recursive: true });
  await writeFile(`${folder}/build/package.wasm`, component);

  if (!isService) {
    await run("cargo", [...transpile, `${folder}/build/package.wasm`, `${folder}/build/index.js`]);

    return;
  }

  await pack(
    `${folder}/build/package.wasm`,
    `${folder}/manifest.toml`,
    `${folder}/build/artifact.wasm`,
  );
}

async function buildWasm(folders: ReadonlyArray<string>) {
  const registry = process.env["CARGO_HOME"] ?? `${homedir()}/.cargo`;
  const flags = [
    `--remap-path-prefix=${registry}=/cargo`,
    `--remap-path-prefix=${process.cwd()}=/src`,
  ];
  const output = `${process.env["CARGO_TARGET_DIR"] ?? "target"}/${target}/release`;

  await buildGo(authority);

  const others = folders.filter((folder) => folder !== authority);
  const builds = others.map(async (folder) => {
    const isGo = existsSync(`${folder}/go.mod`);
    const isDeclared = ["manifest.toml", "world.toml"].some((name) =>
      existsSync(`${folder}/${name}`),
    );

    if (isGo && isDeclared) {
      await buildGo(folder);
    }

    await buildCrate(folder, flags, output);
  });
  const manifests = await exampleManifests();

  await Promise.all([...builds, ...manifests.map(async (manifest) => buildExample(manifest))]);
}

async function buildCrate(folder: string, flags: ReadonlyArray<string>, output: string) {
  if (!existsSync(`${folder}/Cargo.toml`)) {
    return;
  }

  const manifest = crate.parse(parse(await readFile(`${folder}/Cargo.toml`, "utf8")));
  const isComponent = manifest.lib?.["crate-type"]?.includes("cdylib") ?? false;

  if (isComponent) {
    await buildRust(folder, manifest.package.name, flags, output);
  }
}

if (import.meta.main) {
  await buildWasm(await workspaceMembers());
}
