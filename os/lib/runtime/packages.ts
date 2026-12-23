import { parse as parseToml } from "smol-toml";
import { decode, fileOf, type Files } from "~/lib/runtime/core";
import { findTagged } from "~/lib/runtime/package";
import {
  parseMetadata,
  pkgm,
  type CatalogEntry,
  type Descriptor,
  type Release,
} from "~/lib/runtime/pkgm";

export function pack(files: Files): Uint8Array<ArrayBuffer> {
  return new Uint8Array(
    pkgm(
      {
        tag: "pack",
        val: [...files],
      },
      "packed",
    ),
  );
}

export function unpack(bytes: Uint8Array): Map<string, Uint8Array> {
  return new Map(
    pkgm(
      {
        tag: "unpack",
        val: bytes,
      },
      "unpacked",
    ),
  );
}

export function describe(files: Files): Descriptor {
  const text = decode(fileOf(files, "package.toml"));

  return parseMetadata("descriptor", parseToml(text));
}

export function entryOf(item: Pick<Descriptor, "entry">, archive: Uint8Array): Uint8Array {
  return fileOf(unpack(archive), item.entry);
}

export function catalog(release: Release, descriptor: Descriptor): CatalogEntry {
  const item = pkgm(
    {
      tag: "catalog",
      val: {
        release,
        descriptor,
      },
    },
    "parsed",
  );

  return findTagged([item], "catalog-entry").val;
}
