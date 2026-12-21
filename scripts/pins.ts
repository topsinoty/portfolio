import { logger } from "@packages/core/node";
import { install, archiveOnly } from "@packages/pkgm";
import { preparePackages } from "@packages/pkgm/node";

const { archive, build, browser } = await preparePackages(process.argv.includes("--write"));

await Promise.all(
  [build, browser].map(async (lock) => {
    const installation = await install(lock, archive, archiveOnly);

    logger.info(lock.kind, installation.artifacts.size, "verified artifacts");
  }),
);
