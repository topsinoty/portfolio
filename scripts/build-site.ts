import { mkdir, rm, writeFile } from "node:fs/promises";
import paths from "node:path";
import { logger } from "../packages/foundation/node/index.ts";
import { canonicalBytes } from "../packages/foundation/src/index.ts";
import { build } from "../packages/site-build/src/index.ts";
import {
  assembleRelease,
  bundle,
  folder,
  localOrigins,
  releaseIdOf,
  siteInputs,
  sourceIdentity,
  type ReleaseOptions,
} from "./tooling/index.ts";

const os = await folder("os");
const inputs = siteInputs(os);
const source = await sourceIdentity();

const options: ReleaseOptions = {
  profiles: "all",
  origin: process.env["SITE_ORIGIN"] ?? localOrigins.site,
  base: "/",
  features: { system: true },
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

inputs.set("/srv/site/assets/system-entry.js", await bundle("os/srv/site/entry.ts"));

const result = await build(inputs, {
  ...options,
  releaseId,
  sourceDateEpoch: source.sourceDateEpoch,
});

if (!result.ok) {
  throw new Error(JSON.stringify(result.diagnostics));
}

const files = await assembleRelease({
  releaseId,
  source,
  os,
  pages: result.files,
  boot: await bundle("os/boot/boot.ts"),
  worker: await bundle("os/usr/lib/site/build/worker.ts"),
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
