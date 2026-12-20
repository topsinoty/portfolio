import { mkdir, rm, writeFile } from "node:fs/promises";
import paths from "node:path";
import { logger } from "../packages/foundation/node/index.ts";
import { build } from "../packages/site-build/src/index.ts";
import {
  assembleRelease,
  bundle,
  folder,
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
  origin: process.env["SITE_ORIGIN"] ?? "http://127.0.0.1:4390",
  base: "/",
  features: { system: true },
};

const releaseId = await releaseIdOf(source, options);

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

await rm("dist", {
  recursive: true,
  force: true,
});

await Promise.all(
  [...files].map(async ([path, bytes]) => {
    const file = paths.join("dist", path);

    await mkdir(paths.dirname(file), { recursive: true });
    await writeFile(file, bytes);
  }),
);

logger.info("Wrote release", releaseId, "with", files.size, "files");
