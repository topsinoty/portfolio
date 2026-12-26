import { readFile, readdir } from "node:fs/promises";
import { build, type BuildOptions } from "esbuild";
import { moduleFiles } from "@scripts/pkgm/modules";
import { parse } from "smol-toml";
import { comparePaths } from "~/lib/runtime/core";
import { parseMetadata, type Descriptor } from "~/lib/runtime/pkgm";
import * as z from "zod/mini";
import { checkPackage, type PackageIO } from "~/lib/runtime/install";
import type { Interfaces } from "~/lib/runtime/apps";
import { download } from "@scripts/pkgm/network";

const pair = z.tuple([z.string(), z.string()]);
const recordedEntry = z.object({ id: z.string(), wit: z.optional(z.array(pair)) });
const recorded = z.object({ packages: z.array(recordedEntry) });

async function system(): Promise<Interfaces> {
  const names = await readdir("os/share/interfaces");

  return Promise.all(
    names
      .filter((name) => name.endsWith(".wit"))
      .toSorted(comparePaths)
      .map(async (name): Promise<[string, string]> => [
        name,
        await readFile(`os/share/interfaces/${name}`, "utf8"),
      ]),
  );
}

export async function systemInterfaces(except?: string): Promise<Interfaces> {
  const meta = recorded.parse(JSON.parse(await readFile("os/var/lib/pkgm/meta.json", "utf8")));
  const brought = meta.packages
    .filter(({ id }) => id !== except)
    .flatMap(({ wit = [] }) => wit.map(([name, text]): [string, string] => [`${name}.wit`, text]));

  return [...(await system()), ...brought];
}

export const nodeIO: PackageIO = { download, system, interfaces: systemInterfaces };

export async function localWit(item: Descriptor): Promise<Array<[string, string]>> {
  const folder = item.interfaces;

  if (folder === undefined) {
    return [];
  }

  return Promise.all(
    item.provides.map(async (name): Promise<[string, string]> => [
      name,
      await readFile(`modules/${item.id}/${folder}/${name}.wit`, "utf8"),
    ]),
  );
}

export async function descriptors(): Promise<Array<Descriptor>> {
  const entries = await readdir("modules", { withFileTypes: true });

  const names = entries
    .filter((item) => item.isDirectory())
    .map((item) => item.name)
    .toSorted(comparePaths);

  return Promise.all(
    names.map(async (name) => {
      const source = await readFile(`modules/${name}/package.toml`, "utf8");
      const descriptor = parseMetadata("descriptor", parse(source));

      if (descriptor.id !== name) {
        throw new Error(`Incorrect package ID: ${name}`);
      }

      return descriptor;
    }),
  );
}

export async function bundle(
  entry: string,
  options: Pick<BuildOptions, "alias" | "external" | "define"> = {},
): Promise<Uint8Array<ArrayBuffer>> {
  const result = await build({
    alias: Object.fromEntries(moduleFiles()),
    ...options,
    entryPoints: [entry],
    outdir: entry.slice(0, entry.lastIndexOf("/")),
    bundle: true,
    format: "esm",
    target: "es2023",
    platform: "browser",
    write: false,
    minifyWhitespace: true,
    minifyIdentifiers: true,
    legalComments: "inline",
    charset: "utf8",
    logLevel: "silent",
  });

  const [file] = result.outputFiles;

  if (!file || result.outputFiles.length !== 1 || result.warnings.length > 0) {
    throw new Error(
      `${entry}: expected one artifact without warnings. ${JSON.stringify(result.warnings)}`,
    );
  }

  return new Uint8Array(file.contents);
}

export async function compilePackage(item: Descriptor): Promise<Uint8Array<ArrayBuffer>> {
  const component = new Uint8Array(await readFile(`modules/${item.id}/build/package.wasm`));

  await checkPackage({ ...item, wit: await localWit(item) }, component, nodeIO);

  return component;
}
