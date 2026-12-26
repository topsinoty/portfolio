import { execFile } from "node:child_process";
import { readFile, readdir, rm } from "node:fs/promises";
import { promisify } from "node:util";
import { componentEmbed, componentNew } from "@bytecodealliance/jco-transpile/wasm-tools";
import { encode } from "~/lib/runtime/core/text";
import { comparePaths } from "~/lib/runtime/core";
import { callBindgen, generateTypes } from "@bytecodealliance/jco-transpile/component";
import { emit, generate } from "@scripts/emit";

const execute = promisify(execFile);
const interfaces = "os/share/interfaces";
const types = `${interfaces}/types`;
const schema = "os/share/schemas";
const authoring = "os/share/wit";

function nest(source: string) {
  const lines = source.split("\n");
  const header = lines.findIndex((line) => line.startsWith("package "));
  const opened = `${lines[header]?.slice(0, -1) ?? ""} {`;

  return `${lines.with(header, opened).join("\n")}}\n`;
}

async function interfaceTypes() {
  const entries = await readdir(interfaces);
  const names = entries.filter((name) => name.endsWith(".wit")).toSorted(comparePaths);
  const sources = new Map(
    await Promise.all(
      names.map(async (name): Promise<[string, string]> => [
        name,
        await readFile(`${interfaces}/${name}`, "utf8"),
      ]),
    ),
  );
  const files = new Map<string, Uint8Array>();

  const worlds = [...sources].filter(([, source]) => source.includes("\nworld "));

  for (const [name, source] of worlds) {
    const nested = [...sources].filter(([other]) => other !== name).map(([, text]) => nest(text));
    const witSource = [source, ...nested].join("\n");
    const component = await componentNew(await componentEmbed({ dummy: true, witSource }));
    const generated = await callBindgen(() =>
      generateTypes("index", { wit: { tag: "binary", val: component } }),
    );

    for (const [file, bytes] of generated) {
      files.set(`/${name.slice(0, -".wit".length)}/${file}`, bytes);
    }
  }

  return files;
}

async function authoringWit() {
  const [app, core] = await Promise.all([
    readFile(`${interfaces}/app@1.wit`, "utf8"),
    readFile(`${interfaces}/core@1.wit`, "utf8"),
  ]);

  return new Map([["/app@1.wit", encode(`${app}\n${nest(core)}`)]]);
}

async function releaseSchema() {
  const parameters = [
    "run",
    "--quiet",
    "--locked",
    "-p",
    "topsi-pkgm",
    "--example",
    "release-schema",
  ];
  const { stdout } = await execute("cargo", [...parameters, "--features", "schema"]);

  return new Map([["/release.schema.json", encode(stdout)]]);
}

export async function writeContracts() {
  const generated = await interfaceTypes();

  await rm(types, { recursive: true, force: true });
  await emit(generated, types);
  await emit(await releaseSchema(), schema);
  await emit(await authoringWit(), authoring);
}

export async function verifyContracts() {
  const generated = await interfaceTypes();
  const present = await readdir(types, { recursive: true, withFileTypes: true });
  const extra = present
    .filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath.slice(types.length)}/${entry.name}`)
    .filter((name) => !generated.has(name));

  if (extra.length > 0) {
    throw new Error(`Interface types without a WIT, run pnpm contracts: ${extra.join(", ")}`);
  }

  await generate(types, generated, { isWritten: false });
  await generate(schema, await releaseSchema(), { isWritten: false });
  await generate(authoring, await authoringWit(), { isWritten: false });
}
