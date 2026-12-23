import { json } from "node:stream/consumers";
import * as z from "zod/mini";
import { logger } from "~/boot/node/core";
import { emit } from "~/boot/node/emit";
import { archiveOnly, install } from "~/lib/runtime/pkgm";
import { preparePackages, releasePackage, resolvePackages } from "~/boot/node/pkgm";
import { sourceSchema } from "~/boot/node/release";
import { localOrigins, localServices, startOrigins } from "~/boot/node/site-worker";
import { buildSite, folder, runLine } from "~/boot/node";

const [action = "", first = ""] = process.argv.slice(2);

switch (action) {
  case "build": {
    const source = sourceSchema.parse(await json(process.stdin));
    const { releaseId, files } = await buildSite(source, process.env);

    await emit(files);
    logger.info("Built release", releaseId, "with", files.size, "files");
    break;
  }

  case "serve": {
    const services = localServices(await folder("dist"));

    await startOrigins(services.handlers);
    logger.info(`CV available at ${localOrigins.site}`);
    break;
  }

  case "sh": {
    process.exitCode = await runLine("os", first, process.stdout);
    break;
  }

  case "package": {
    await emit(await releasePackage(first));
    break;
  }

  case "lock": {
    const resolution = z.enum(["lock", "update"]).parse(first || "lock");
    const { pins } = await resolvePackages(resolution);

    await emit(pins);
    break;
  }

  case "validate": {
    const { archive, build, boot, packages } = await preparePackages();

    logger.info(packages.length, "descriptors and public interface exports verified");

    await Promise.all(
      [build, boot].map(async (lock) => {
        const result = await install(lock, archive, archiveOnly);

        logger.info(lock.kind, result.artifacts.size, "verified artifacts");
      }),
    );

    break;
  }

  default: {
    throw new Error("Unknown host operation");
  }
}
