import { parse as parseToml } from "smol-toml";
import { decode, type Files } from "~/lib/runtime/core";
import { answer } from "~/lib/runtime/package";
import {
  parseMetadata,
  pkgm,
  type CatalogEntry,
  type Descriptor,
  type Release,
} from "~/lib/runtime/pkgm";

export function pack(files: Files): Uint8Array<ArrayBuffer> {
  return new Uint8Array(pkgm({ pack: { files: [...files] } }, "packed").bytes);
}

export function unpack(bytes: Uint8Array): Map<string, Uint8Array> {
  return new Map(pkgm({ unpack: { bytes } }, "unpacked").files);
}

export function fileOf(files: Files, path: string): Uint8Array {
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
