import { mkdir, rm, writeFile } from "node:fs/promises";
import paths from "node:path";
import { logger } from "../packages/core/node/index.ts";
import { buildSite } from "../os/boot/node/index.ts";

const { releaseId, files } = await buildSite(process.env);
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
