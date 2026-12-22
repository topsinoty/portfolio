import { stringify } from "smol-toml";
import { encode } from "~/usr/lib/runtime/core";
import { packageKey } from "~/usr/lib/runtime/pkgm";
import { descriptors } from "~/boot/node/pkgm/compile";
import { preparePackages, publishedEntry } from "~/boot/node/pkgm/pins";

export async function releasePackage(tag: string, commit: string) {
  const local = await descriptors();
  const item = local.find((entry) => `package-${packageKey(entry)}` === tag);

  if (!item) {
    throw new Error("Expected package-<id>@<exact version>");
  }

  const { archive, packages } = await preparePackages();
  const pinned = packages.find((entry) => entry.id === item.id);
  const bytes = pinned && archive.get(pinned.sha256);

  if (!bytes) {
    throw new Error(`Missing artifact: ${tag}`);
  }

  const descriptor = {
    ...item,
    entry: "package.bin",
  };

  const entry = await publishedEntry(descriptor, bytes, commit);

  return new Map([
    ["/package.bin", bytes],
    ["/release.toml", encode(stringify(entry))],
    ["/package.toml", encode(stringify(descriptor))],
  ]);
}
