import { copyFile, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import paths from "node:path";
import { componentize } from "@bytecodealliance/componentize-js";
import { run } from "@scripts/core";
import { bundle } from "@scripts/pkgm";
import { buildWasm } from "@scripts/wasm";

export const examples = "docs/examples";

const world = "topsi:app/application";
const interfaces = "os/share/interfaces";

async function witFolder(folder: string) {
  await mkdir(`${folder}/deps/core`, { recursive: true });
  await copyFile(`${interfaces}/app@1.wit`, `${folder}/app@1.wit`);
  await copyFile(`${interfaces}/core@1.wit`, `${folder}/deps/core/core@1.wit`);
}

async function typescript(kind: string, wit: string, scratch: string) {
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

async function python(kind: string, wit: string) {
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

export async function exampleKinds() {
  const entries = await readdir(examples, { withFileTypes: true });

  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .toSorted((left, right) => left.localeCompare(right));
}

export async function buildExamples() {
  const scratch = await mkdtemp(paths.join(tmpdir(), "examples-"));
  const wit = `${scratch}/wit`;

  try {
    await witFolder(wit);

    const kinds = await exampleKinds();

    await buildWasm(kinds.map((kind) => `${examples}/${kind}/rust`));

    for (const kind of kinds) {
      await typescript(kind, wit, scratch);
      await python(kind, wit);
    }
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
