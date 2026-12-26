import { stringify } from "smol-toml";
import { encode } from "~/lib/runtime/core";
import { packageKey } from "~/lib/runtime/pkgm";
import { preparePackages } from "@scripts/pkgm/pins";

export async function releasePackage(tag: string) {
  const { archive, packages } = await preparePackages();
  const item = packages.find((entry) => `package-${packageKey(entry)}` === tag);
  const bytes = item && archive.get(item.id);

  if (!item || !bytes) {
    throw new Error("Expected package-<id>@<exact version>");
  }

  const { wit = [], ...entry } = item;
  const record = {
    ...Object.fromEntries(Object.entries(entry).filter(([key]) => key !== "url")),
    ...(wit.length > 0 && { interfaces: "." }),
    wasm: `${item.id}.wasm`,
  };

  return new Map([
    [`/${item.id}.wasm`, bytes],
    ["/package.toml", encode(stringify(record))],
    ...wit.map(([name, text]): [string, Uint8Array] => [`/${name}.wit`, encode(text)]),
  ]);
}
