import { canonicalBytes } from "../../../packages/core/src/index.ts";
import { preparePackages } from "../../../packages/pkgm/node/index.ts";
import {
  assembleRelease,
  releaseIdOf,
  sourceIdentity,
  type ReleaseOptions,
} from "../../../packages/release/node/index.ts";
import { localOrigins } from "../../../packages/site-worker/node/index.ts";
import { buildPages, isSiteCommand } from "./build.ts";
import { firmware } from "./firmware.ts";
import { installation } from "./installation.ts";
import { folder } from "./snapshot.ts";

export async function buildSite(environment: Readonly<Record<string, string | undefined>>) {
  const os = await folder("os");

  const { build, browser, archive } = await preparePackages();
  const hasSystem = browser.packages.length > 0;

  const source = await sourceIdentity();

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

  const files = await assembleRelease({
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
