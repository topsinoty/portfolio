import { assembleRelease } from "~/lib/runtime/release";
import { preparePackages, transpilerBytes } from "~/boot/node/pkgm";
import { releaseIdOf, type SourceIdentity, type ReleaseOptions } from "~/boot/node/release";
import { localOrigins } from "~/boot/node/site-worker";
import { buildPages } from "~/boot/node/build";
import { firmware } from "~/boot/node/firmware";
import { installation } from "~/boot/node/installation";
import { folder } from "~/boot/node/snapshot";
import { transpilerFolder } from "~/lib/runtime/transpile";

export async function buildSite(
  source: SourceIdentity,
  environment: Readonly<Record<string, string | undefined>>,
) {
  const tools = await transpilerBytes();

  const os = new Map([
    ...(await folder("os")),
    ...tools
      .entries()
      .map(([name, bytes]): [string, Uint8Array] => [`${transpilerFolder}/${name}`, bytes]),
  ]);

  const { boot, archive } = await preparePackages();
  const hasSystem = boot.packages.length > 0;

  const options: ReleaseOptions = {
    profiles: "all",
    origin: environment["SITE_ORIGIN"] ?? localOrigins.site,
    base: "/",
    features: {
      system: hasSystem,
      pinned: true,
    },
  };

  const releaseId = await releaseIdOf(source, options);

  const release = hasSystem ? await installation(boot, archive, os) : undefined;

  const runtime = await firmware(os, release);

  const pages = buildPages(os, {
    ...options,
    releaseId,
    sourceDateEpoch: source.sourceDateEpoch,
  });

  const files = assembleRelease({
    releaseId,
    source,
    os,
    pages,
    runtime,
  });

  return {
    releaseId,
    files,
  };
}
