import { existsSync } from "node:fs";
import { copyFile, glob, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import paths from "node:path";
import { componentize } from "@bytecodealliance/componentize-js";
import { componentNew } from "@bytecodealliance/jco-transpile/wasm-tools";
import { parse } from "smol-toml";
import * as z from "zod/mini";
import { run } from "@scripts/core";
import { bundle } from "@scripts/pkgm";

export const examples = "docs/examples";

const world = "topsi:app/application";
const wit = "os/share/wit/app@1.wit";
const target = "wasm32-unknown-unknown";
const crate = z.object({ package: z.object({ name: z.string() }) });

async function rust(kind: string) {
  const folder = `${examples}/${kind}/rust`;
  const { name } = crate.parse(parse(await readFile(`${folder}/Cargo.toml`, "utf8"))).package;
  const manifest = ["--manifest-path", `${folder}/Cargo.toml`];

  await copyFile(wit, `${folder}/app@1.wit`);
  await run("cargo", ["build", "--locked", "--release", "--target", target, ...manifest]);

  const core = await readFile(
    `${folder}/target/${target}/release/${name.replaceAll("-", "_")}.wasm`,
  );

  await mkdir(`${folder}/build`, { recursive: true });
  await writeFile(`${folder}/build/package.wasm`, await componentNew(core));
}

async function typescript(kind: string, scratch: string) {
  const sourcePath = `${scratch}/${kind}.js`;

  await writeFile(sourcePath, await bundle(`${examples}/${kind}/ts/app.ts`));

  const { component } = await componentize({
    sourcePath,
    witPath: wit,
    worldName: world,
    disableFeatures: ["stdio", "random", "clocks", "http", "fetch-event"],
  });

  await mkdir(`${examples}/${kind}/ts/build`, { recursive: true });
  await writeFile(`${examples}/${kind}/ts/build/package.wasm`, component);
}

async function python(kind: string) {
  const folder = `${examples}/${kind}/py`;
  const tool = ["run", "--no-project", "--with", "componentize-py==0.26.0", "componentize-py"];

  await mkdir(`${folder}/build`, { recursive: true });
  await run("uv", [
    ...tool,
    "-d",
    wit,
    "-w",
    world,
    "componentize",
    "--stub-wasi",
    "-p",
    folder,
    "-o",
    `${folder}/build/package.wasm`,
    "app",
  ]);
}

export async function exampleWit(kind: string): Promise<Array<[string, string]>> {
  const files = await Array.fromAsync(glob(`${examples}/${kind}/wit/*.wit`));

  return Promise.all(
    files.map(async (file): Promise<[string, string]> => [
      paths.basename(file, ".wit"),
      await readFile(file, "utf8"),
    ]),
  );
}

export async function exampleKinds() {
  const entries = await readdir(examples, { withFileTypes: true });

  return entries
    .filter((entry) => existsSync(`${examples}/${entry.name}/package.toml`))
    .map((entry) => entry.name)
    .toSorted((left, right) => left.localeCompare(right));
}

export async function buildExamples() {
  const scratch = await mkdtemp(paths.join(tmpdir(), "examples-"));

  const kinds = await exampleKinds();

  try {
    for (const kind of kinds) {
      await rust(kind);
      await typescript(kind, scratch);
      await python(kind);
    }
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
