import { parse as parseModule } from "es-module-lexer/js";
import { parse as parseToml } from "smol-toml";
import { decode, readChecked, readLimited, type Files } from "~/usr/lib/runtime/core";
import { answer } from "~/usr/lib/runtime/package";
import {
  acceptRelease,
  parseDefinition,
  parseMetadata,
  pkgm,
  type CatalogEntry,
  type Descriptor,
  type Release,
  type Source,
} from "~/usr/lib/runtime/pkgm";

export interface PackageIO {
  download(address: string): Promise<Response>;
  definition(name: string): Promise<string>;
}

const recordLimit = 65_536;

export function pack(files: Files): Uint8Array<ArrayBuffer> {
  return new Uint8Array(pkgm({ pack: { files: [...files] } }, "packed").bytes);
}

export function unpack(bytes: Uint8Array): Map<string, Uint8Array> {
  return new Map(pkgm({ unpack: { bytes } }, "unpacked").files);
}

function fileOf(files: Files, path: string): Uint8Array {
  const bytes = files.get(path);

  if (!bytes) {
    throw new Error(`MISSING_FILE: ${path}`);
  }

  return bytes;
}

export function describe(files: Files): Descriptor {
  const text = decode(fileOf(files, "package.toml"));

  return parseMetadata("descriptor", parseToml(text));
}

export function entryOf(item: Pick<Descriptor, "entry">, archive: Uint8Array): Uint8Array {
  return fileOf(unpack(archive), item.entry);
}

export function catalog(release: Release, descriptor: Descriptor): CatalogEntry {
  return answer(
    [
      pkgm(
        {
          catalog: {
            release,
            descriptor,
          },
        },
        "parsed",
      ).item,
    ],
    "catalogEntry",
  );
}

export async function checkPackage(item: Descriptor, files: Files, io: PackageIO): Promise<void> {
  const entry = fileOf(files, item.entry);
  const contracts = [...item.provides, ...item.requires, ...item.uses];

  const definitions = await Promise.all(
    contracts.map(async (name) => parseDefinition(name, await io.definition(name))),
  );

  if (item.format !== "js-module") {
    return;
  }

  const [found, exported] = parseModule(decode(entry));
  const names = new Set(exported.map((record) => ("name" in record ? record.name : "")));

  for (const [index, contract] of contracts.entries()) {
    const missing = definitions[index]?.exports.find((name) => !names.has(name));

    if (missing !== undefined && item.provides.includes(contract)) {
      throw new Error(`${item.id}: ${contract} requires export ${missing}`);
    }
  }

  const { allowed } = pkgm(
    {
      checkImports: {
        declared: item.requires.map((name) => `topsi:${name}`),
        actual: found
          .filter((record) => record.type !== "import-meta")
          .map((record) => record.specifier ?? ""),
      },
    },
    "importsAllowed",
  );

  if (!allowed) {
    throw new Error(`${item.id}: imports outside ${item.requires.join(", ") || "nothing"}`);
  }
}

export async function fetchPackage(id: string, source: Source, address: string, io: PackageIO) {
  const text = decode(await readLimited(await io.download(address), recordLimit));
  const release = acceptRelease(id, source, text);
  const archive = await readChecked(await io.download(release.url), release);
  const files = unpack(archive);
  const entry = catalog(release, describe(files));

  await checkPackage(entry, files, io);

  return {
    entry,
    archive,
  };
}

export function installChanges(
  lock: string,
  entry: CatalogEntry,
  source: Source,
  reserved: ReadonlyArray<string>,
  swappable: ReadonlyArray<string>,
) {
  return pkgm(
    {
      install: {
        lock,
        entry,
        source,
        reserved: [...reserved],
        swappable: [...swappable],
      },
    },
    "changes",
  ).changes;
}

export function uninstallChanges(lock: string, id: string) {
  return pkgm(
    {
      uninstall: {
        lock,
        id,
      },
    },
    "changes",
  ).changes;
}
