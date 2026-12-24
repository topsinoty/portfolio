import { assembleRelease } from "~/lib/runtime/release";
import { preparePackages, transpilerBytes } from "@tools/pkgm";
import { releaseIdOf, type SourceIdentity } from "@tools/release";
import { localOrigins } from "@tools/site-worker";
import { buildPages } from "@tools/build";
import { firmware } from "@tools/firmware";
import { installation } from "@tools/installation";
import { folder } from "@tools/snapshot";
import { transpilerFolder } from "~/lib/runtime/transpile";
import type { BuildOptions } from "~/lib/site/build/run";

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

  const options: Omit<BuildOptions, "releaseId" | "sourceDateEpoch"> = {
    profiles: "all",
    origin: environment["SITE_ORIGIN"] ?? localOrigins.site,
    base: "/",
    features: {
      system: hasSystem,
      pinned: true,
    },
  };

  const releaseId = await releaseIdOf();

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
