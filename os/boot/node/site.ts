import { canonicalBytes } from "~/usr/lib/runtime/core";
import { assembleRelease } from "~/usr/lib/runtime/release";
import { preparePackages } from "~/boot/node/pkgm";
import { releaseIdOf, type SourceIdentity, type ReleaseOptions } from "~/boot/node/release";
import { localOrigins } from "~/boot/node/site-worker";
import { buildPages, isSiteCommand } from "~/boot/node/build";
import { firmware } from "~/boot/node/firmware";
import { installation } from "~/boot/node/installation";
import { folder } from "~/boot/node/snapshot";

export async function buildSite(
  source: SourceIdentity,
  environment: Readonly<Record<string, string | undefined>>,
) {
  const os = await folder("os");

  const { build, browser, archive } = await preparePackages();
  const hasSystem = browser.packages.length > 0;

  const options: ReleaseOptions = {
    profiles: "all",
    origin: environment["SITE_ORIGIN"] ?? localOrigins.site,
    base: "/",
    features: {
      system: hasSystem,
      pinned: true,
    },
  };

  const origins = {
    site: options.origin,
    preview: environment["PREVIEW_ORIGIN"] ?? localOrigins.preview,
    runner: environment["RUNNER_ORIGIN"] ?? localOrigins.runner,
    auth: environment["AUTH_ORIGIN"] ?? localOrigins.auth,
  };

  const releaseId = await releaseIdOf(source, {
    ...options,
    origins,
  });

  os.set("/etc/origins.json", canonicalBytes(origins));

  const release = hasSystem ? await installation(browser, archive, os) : undefined;
  const runtime = await firmware(os, release);
  const builder = await installation(build, archive, os, isSiteCommand);
  const { commit, sourceDateEpoch } = source;

  const pages = await buildPages(
    builder,
    os,
    {
      ...options,
      releaseId,
      sourceDateEpoch,
    },
    {
      releaseId,
      commit,
      sourceDateEpoch,
    },
  );

  const files = assembleRelease({
    releaseId,
    source,
    os,
    pages,
    runtime,
    installed: release?.files ?? new Map(),
  });

  return {
    releaseId,
    files,
  };
}
