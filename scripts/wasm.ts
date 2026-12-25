import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { componentNew } from "@bytecodealliance/jco-transpile/wasm-tools";
import { parse } from "smol-toml";
import * as z from "zod/mini";
import { encode } from "~/lib/runtime/core/text";
import { componentModule } from "~/lib/runtime/transpile";
import { nodeTranspiler } from "@scripts/pkgm/transpiler";
import { emit } from "@scripts/emit";
import { run } from "@scripts/core";

const target = "wasm32-unknown-unknown";
const members = z.object({ members: z.array(z.string()) });
const workspace = z.object({ workspace: members });
const crate = z.object({ package: z.object({ name: z.string() }) });

const separator = "\u{1F}";

export async function workspaceMembers() {
  const text = await readFile("Cargo.toml", "utf8");

  return workspace.parse(parse(text)).workspace.members;
}

export async function buildWasm(folders: ReadonlyArray<string>) {
  const registry = process.env["CARGO_HOME"] ?? `${homedir()}/.cargo`;
  const flags = [
    `--remap-path-prefix=${registry}=/cargo`,
    `--remap-path-prefix=${process.cwd()}=/src`,
  ];
  const output = `${process.env["CARGO_TARGET_DIR"] ?? "target"}/${target}/release`;
  const tools = await nodeTranspiler();

  for (const folder of folders) {
    const manifest = await readFile(`${folder}/Cargo.toml`, "utf8");
    const { name } = crate.parse(parse(manifest)).package;

    await run("cargo", ["build", "--locked", "--target", target, "--release", "-p", name], {
      env: { ...process.env, CARGO_ENCODED_RUSTFLAGS: flags.join(separator) },
    });

    const component = await componentNew(
      await readFile(`${output}/${name.replaceAll("-", "_")}.wasm`),
    );
    const files = new Map([
      ["/package.wasm", component],
      ["/index.js", encode(componentModule(tools, component))],
    ]);

    await emit(files, `${folder}/build`);
  }
}

if (import.meta.main) {
  const folders = await workspaceMembers();

  await buildWasm(folders.filter((folder) => folder.startsWith("modules/")));
}
