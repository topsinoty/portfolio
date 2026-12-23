import { readFile, readdir } from "node:fs/promises";
import { build, type BuildOptions } from "esbuild";
import { parse } from "smol-toml";
import { comparePaths, decode, encode } from "~/lib/runtime/core";
import { parseMetadata, type Descriptor } from "~/lib/runtime/pkgm";
import { linkModule } from "~/lib/runtime/compile";
import { checkPackage, type PackageIO } from "~/lib/runtime/install";
import { download } from "~/boot/node/pkgm/network";
import { nodeTranspiler } from "~/boot/node/pkgm/transpiler";

export const nodeIO: PackageIO = {
  download,
  async definition(name) {
    return readFile(`os/share/interfaces/${name}.toml`, "utf8");
  },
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

function imports(item: Descriptor, all: Array<Descriptor>): Map<string, string> {
  const addresses = new Map<string, string>();

  for (const dependency of all) {
    const service = (item.requires ?? []).find((name) => dependency.provides.includes(name));

    if (service) {
      addresses.set(`@packages/${dependency.id}`, `topsi:${service}`);
    }
  }

  return addresses;
}

export async function bundle(
  entry: string,
  options: Pick<BuildOptions, "external" | "define"> = {},
): Promise<Uint8Array<ArrayBuffer>> {
  const result = await build({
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

export async function compilePackage(
  item: Descriptor,
  all: Array<Descriptor>,
): Promise<Uint8Array<ArrayBuffer>> {
  const entry = `packages/${item.id}/${item.entry}`;

  if (item.format === "html" || item.format === "wasm") {
    return new Uint8Array(await readFile(entry));
  }

  if (item.format === "component") {
    const component = new Uint8Array(await readFile(entry));

    await checkPackage(item, new Map([[item.entry, component]]), nodeIO);

    return component;
  }

  const artifact = await bundle(entry, { external: ["@packages/*"] });
  const source = decode(artifact);
  const linked = encode(linkModule(source, imports(item, all)));

  await checkPackage(item, new Map([[item.entry, linked]]), nodeIO);

  return linked;
}
