import { mkdir, rm, writeFile } from "node:fs/promises";
import paths from "node:path";
import { logger } from "../packages/core/node/index.ts";
import { canonicalBytes } from "../packages/core/src/index.ts";
import {
  assembleRelease,
  releaseIdOf,
  sourceIdentity,
  type ReleaseOptions,
} from "../packages/release/node/index.ts";
import {
  firmware,
  installation,
  buildPages,
  folder,
  isSiteCommand,
} from "../os/boot/node/index.ts";
import { preparePackages } from "../packages/pkgm/node/index.ts";
import { localOrigins } from "../packages/site-worker/node/index.ts";

const os = await folder("os");

const { build, browser, archive } = await preparePackages();
const hasSystem = browser.packages.length > 0;

const source = await sourceIdentity();

const options: ReleaseOptions = {
  profiles: "all",
  origin: process.env["SITE_ORIGIN"] ?? localOrigins.site,
  base: "/",
  features: {
    system: hasSystem,
    pinned: true,
  },
};

const origins = {
  site: options.origin,
  preview: process.env["PREVIEW_ORIGIN"] ?? localOrigins.preview,
  runner: process.env["RUNNER_ORIGIN"] ?? localOrigins.runner,
  auth: process.env["AUTH_ORIGIN"] ?? localOrigins.auth,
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

const out = process.env["OUT_DIR"] ?? "dist";

await rm(out, {
  recursive: true,
  force: true,
});

await Promise.all(
  [...files].map(async ([path, bytes]) => {
    const file = paths.join(out, path);

    await mkdir(paths.dirname(file), { recursive: true });
    await writeFile(file, bytes);
  }),
);

logger.info("Wrote release", releaseId, "with", files.size, "files");
