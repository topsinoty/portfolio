import { readFile, readdir } from "node:fs/promises";
import { build, type BuildOptions } from "esbuild";
import { moduleFiles } from "@tools/pkgm/modules";
import { parse } from "smol-toml";
import { comparePaths } from "~/lib/runtime/core";
import { parseMetadata, type Descriptor } from "~/lib/runtime/pkgm";
import { checkPackage, type PackageIO } from "~/lib/runtime/install";
import { download } from "@tools/pkgm/network";
import { nodeTranspiler } from "@tools/pkgm/transpiler";

export const nodeIO: PackageIO = {
  download,
  async interfaces() {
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
  },
  transpiler: nodeTranspiler,
};

export async function descriptors(): Promise<Array<Descriptor>> {
  const entries = await readdir("packages", { withFileTypes: true });

  const names = entries
    .filter((item) => item.isDirectory())
    .map((item) => item.name)
    .toSorted(comparePaths);

  return Promise.all(
    names.map(async (name) => {
      const source = await readFile(`packages/${name}/package.toml`, "utf8");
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
  options: Pick<BuildOptions, "external" | "define"> = {},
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
  const component = new Uint8Array(await readFile(`packages/${item.id}/build/package.wasm`));

  await checkPackage(item, component, nodeIO);

  return component;
}
