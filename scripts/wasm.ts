import { existsSync } from "node:fs";
import { glob, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import paths from "node:path";
import { componentize } from "@bytecodealliance/componentize-js";
import { componentEmbed, componentNew } from "@bytecodealliance/jco-transpile/wasm-tools";
import { transform } from "esbuild";
import { parse } from "smol-toml";
import * as z from "zod/mini";
import { emit } from "@scripts/emit";
import { run } from "@scripts/core";

const target = "wasm32-unknown-unknown";
const members = z.object({ members: z.array(z.string()) });
const workspace = z.object({ workspace: members });
const kinds = z.array(z.string());
const library = z.object({ "crate-type": z.optional(kinds) });
const named = z.object({ name: z.string() });
const crate = z.object({ package: named, lib: z.optional(library) });

const examples = "docs/examples";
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

export async function workspaceMembers() {
  const crates = workspace.parse(parse(await readFile("Cargo.toml", "utf8"))).workspace.members;
  const work = await readFile("go.work", "utf8");
  const lines = work.split("\n").map((line) => line.trim());
  const modules = lines
    .filter((line) => line.startsWith("./modules/"))
    .map((line) => line.slice(2));

  return [...new Set([...crates, ...modules])];
}

export async function pack(component: string, manifest: string, artifact: string) {
  await run("go", ["run", "./modules/boot/loader/pack", component, manifest, artifact]);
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
      witPath: `${folder}/build/wit`,
      worldName: `module:${kind}/${kind}`,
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
  const name = paths.basename(folder);
  const world = `module:${name}/${name}`;
  const witPath = paths.resolve(folder, "build/wit");
  const core = `${folder}/build/core.wasm`;

  await run("go", [
    "tool",
    "wit-bindgen-go",
    "generate",
    "--world",
    world,
    "--out",
    `${folder}/build/gen`,
    witPath,
  ]);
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

  await finish(folder, await componentNew(await componentEmbed({ binary, witPath, world })));
}

async function finish(folder: string, component: Uint8Array) {
  const isService = existsSync(`${folder}/manifest.toml`);

  await emit(new Map([["/package.wasm", component]]), `${folder}/build`);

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

export async function buildWasm(folders: ReadonlyArray<string>) {
  const registry = process.env["CARGO_HOME"] ?? `${homedir()}/.cargo`;
  const flags = [
    `--remap-path-prefix=${registry}=/cargo`,
    `--remap-path-prefix=${process.cwd()}=/src`,
  ];
  const output = `${process.env["CARGO_TARGET_DIR"] ?? "target"}/${target}/release`;

  for (const folder of folders) {
    const isGo = existsSync(`${folder}/go.mod`);
    const isDeclared = ["manifest.toml", "world.toml"].some((name) =>
      existsSync(`${folder}/${name}`),
    );

    if (isGo && isDeclared) {
      await buildGo(folder);
    }

    await buildCrate(folder, flags, output);
  }

  const manifests = await exampleManifests();

  for (const manifest of manifests) {
    await buildExample(manifest);
  }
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
  const folders = await workspaceMembers();

  await buildWasm(folders.filter((folder) => folder.startsWith("modules/")));
}
