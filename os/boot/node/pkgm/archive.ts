import { stringify } from "smol-toml";
import { create } from "@packages/pkgm/build/index.js";

function encode(value: string): Uint8Array<ArrayBuffer> { return new TextEncoder().encode(value); }
function packageKey(value: { id: string; version: string }): string {
  const [effect] = create({}).step({ id: value.id, version: value.version, type: "packageKey" });
  if (effect?.type !== "packageKey") throw new Error("PKGM_NO_KEY");
  return effect.key;
}
import { descriptors } from "./compile.ts";
import { preparePackages, publishedEntry } from "./pins.ts";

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
