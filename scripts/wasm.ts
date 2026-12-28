import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import paths from "node:path";
import { componentize } from "@bytecodealliance/componentize-js";
import { componentNew } from "@bytecodealliance/jco-transpile/wasm-tools";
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

const contracts = z.object({ imports: z.array(z.string()), exports: z.array(z.string()) });
const releases = z.array(
  z.object({ service: z.string(), version: z.string(), interface: z.string() }),
);

const examples = "docs/examples";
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

async function serviceWorld(manifest: string, folder: string) {
  const declared = contracts.parse(parse(await readFile(manifest, "utf8")));
  const catalog = releases.parse(
    JSON.parse(await readFile("os/share/contracts/catalog.json", "utf8")),
  );
  const alias = (reference: string) =>
    catalog.find((entry) => `${entry.service}@${entry.version}` === reference)?.interface ??
    reference;
  const lines = [
    ...declared.imports.map((reference) => `import ${alias(reference)};`),
    ...declared.exports.map((reference) => `export ${alias(reference)};`),
  ];

  await cp("os/share/contracts/wit/deps", `${folder}/deps`, { recursive: true });
  await writeFile(
    `${folder}/world.wit`,
    `package os:example;\nworld service { ${lines.join(" ")} }\n`,
  );
}

async function buildExample(kind: string, manifest: string) {
  const folder = `${examples}/${kind}/ts`;
  const scratch = await mkdtemp(paths.join(tmpdir(), "service-"));

  try {
    await serviceWorld(manifest, scratch);
    const source = await readFile(`${folder}/${kind}.ts`, "utf8");
    const { code } = await transform(source, { loader: "ts", format: "esm" });

    await writeFile(`${scratch}/${kind}.js`, code);

    const { component } = await componentize({
      sourcePath: `${scratch}/${kind}.js`,
      witPath: scratch,
      worldName: "os:example/service",
      disableFeatures: ["stdio", "random", "clocks", "http", "fetch-event"],
    });

    await mkdir(`${folder}/build`, { recursive: true });
    await writeFile(`${folder}/build/package.wasm`, component);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }

  await run("cargo", [
    ...pack,
    `${folder}/build/package.wasm`,
    manifest,
    `${folder}/build/artifact.wasm`,
  ]);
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

  const kind = paths.basename(folder);

  if (isService && existsSync(`${examples}/${kind}/ts/${kind}.ts`)) {
    await buildExample(kind, `${folder}/manifest.toml`);
  }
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
