import { logger } from "../packages/core/node/index.ts";
import { install, archiveOnly } from "../packages/pkgm/src/index.ts";
import { preparePackages } from "../packages/pkgm/node/index.ts";

const { archive, build, browser } = await preparePackages(process.argv.includes("--write"));

await Promise.all(
  [build, browser].map(async (lock) => {
    const installation = await install(lock, archive, archiveOnly);

    logger.info(lock.kind, installation.artifacts.size, "verified artifacts");
  }),
);
