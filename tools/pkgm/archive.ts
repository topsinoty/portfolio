import { canonicalBytes } from "~/lib/runtime/core";
import { packageKey } from "~/lib/runtime/pkgm";
import { preparePackages } from "@tools/pkgm/pins";

export async function releasePackage(tag: string) {
  const { archive, packages } = await preparePackages();
  const item = packages.find((entry) => `package-${packageKey(entry)}` === tag);
  const bytes = item && archive.get(item.id);

  if (!item || !bytes) {
    throw new Error("Expected package-<id>@<exact version>");
  }

  const { url, ...descriptor } = item;

  return new Map([
    [`/${item.id}.wasm`, bytes],
    [
      "/release.json",
      canonicalBytes({
        ...descriptor,
        wasm: url,
      }),
    ],
  ]);
}
