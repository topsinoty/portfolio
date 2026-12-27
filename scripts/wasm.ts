import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { componentNew } from "@bytecodealliance/jco-transpile/wasm-tools";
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

const separator = "\u{1F}";
const pack = [
  "run",
  "--quiet",
  "--locked",
  "--release",
  "-p",
  "os-loader",
  "--example",
  "pack",
  "--",
];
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
  const text = await readFile("Cargo.toml", "utf8");

  return workspace.parse(parse(text)).workspace.members;
}

async function buildComponent(
  folder: string,
  name: string,
  flags: ReadonlyArray<string>,
  output: string,
) {
  await run("cargo", ["build", "--locked", "--target", target, "--release", "-p", name], {
    env: { ...process.env, CARGO_ENCODED_RUSTFLAGS: flags.join(separator) },
  });

  const component = await componentNew(
    await readFile(`${output}/${name.replaceAll("-", "_")}.wasm`),
  );

  const isService = existsSync(`${folder}/manifest.toml`);
  const step = isService
    ? [
        ...pack,
        `${folder}/build/package.wasm`,
        `${folder}/manifest.toml`,
        `${folder}/build/artifact.wasm`,
      ]
    : [...transpile, `${folder}/build/package.wasm`, `${folder}/build/index.js`];

  await emit(new Map([["/package.wasm", component]]), `${folder}/build`);
  await run("cargo", step);
}

export async function buildWasm(folders: ReadonlyArray<string>) {
  const registry = process.env["CARGO_HOME"] ?? `${homedir()}/.cargo`;
  const flags = [
    `--remap-path-prefix=${registry}=/cargo`,
    `--remap-path-prefix=${process.cwd()}=/src`,
  ];
  const output = `${process.env["CARGO_TARGET_DIR"] ?? "target"}/${target}/release`;

  for (const folder of folders) {
    const manifest = crate.parse(parse(await readFile(`${folder}/Cargo.toml`, "utf8")));
    const { name } = manifest.package;
    const isComponent = manifest.lib?.["crate-type"]?.includes("cdylib") ?? false;

    if (isComponent) {
      await buildComponent(folder, name, flags, output);
    }
  }
}

if (import.meta.main) {
  const folders = await workspaceMembers();

  await buildWasm(folders.filter((folder) => folder.startsWith("modules/")));
}
