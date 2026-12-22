import { canonicalBytes } from "~/usr/lib/runtime/core";
import { packageKey } from "~/usr/lib/runtime/pkgm";
import { preparePackages } from "~/boot/node/pkgm/pins";

export async function releasePackage(tag: string) {
  const { archive, packages } = await preparePackages();
  const item = packages.find((entry) => `package-${packageKey(entry)}` === tag);
  const bytes = item && archive.get(item.sha256);

  if (!item || !bytes) {
    throw new Error("Expected package-<id>@<exact version>");
  }

  const { id, version, url, sha256, size, repo, commit } = item;

  return new Map([
    ["/package.zip", bytes],
    [
      "/release.json",
      canonicalBytes({
        id,
        version,
        url,
        sha256,
        size,
        repo,
        commit,
      }),
    ],
  ]);
}
