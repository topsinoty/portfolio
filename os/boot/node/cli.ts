import { mkdir, writeFile } from "node:fs/promises";
import { json } from "node:stream/consumers";
import paths from "node:path";
import * as z from "zod/mini";
import { isFilePath, type Files } from "~/usr/lib/runtime/core";
import { logger } from "~/boot/node/core";
import { archiveOnly, commitHash, install } from "~/usr/lib/runtime/pkgm";
import { preparePackages, releasePackage, resolvePackages } from "~/boot/node/pkgm";
import { sourceSchema } from "~/boot/node/release";
import { localOrigins, localServices, startOrigins } from "~/boot/node/site-worker";
import { buildSite, folder, runLine } from "~/boot/node";

const [action = "", first = "", second = ""] = process.argv.slice(2);

async function emit(files: Files) {
  const directory = process.env["OUTPUT"];

  if (!directory) {
    throw new Error("Missing staging directory");
  }

  await Promise.all(
    files.entries().map(async ([name, bytes]) => {
      if (!isFilePath(name)) {
        throw new Error(`Invalid file path: ${name}`);
      }

      const file = paths.join(directory, name);

      await mkdir(paths.dirname(file), { recursive: true });
      await writeFile(file, bytes);
    }),
  );
}

switch (action) {
  case "build": {
    const source = sourceSchema.parse(await json(process.stdin));
    const { releaseId, files } = await buildSite(source, process.env);

    await emit(files);
    logger.info("Built release", releaseId, "with", files.size, "files");
    break;
  }

  case "serve": {
    const services = await localServices(await folder("dist"));

    await startOrigins(services.handlers);
    logger.info(`CV available at ${localOrigins.site}`);
    break;
  }

  case "sh": {
    process.exitCode = await runLine("os", first, process.stdout);
    break;
  }

  case "package": {
    await emit(await releasePackage(first, commitHash.parse(second)));
    break;
  }

  case "lock": {
    const resolution = z.enum(["lock", "update"]).parse(first || "lock");
    const commits = z.record(z.string(), commitHash).parse(await json(process.stdin));
    const { pins } = await resolvePackages(resolution, commits);

    await emit(pins);
    break;
  }

  case "validate": {
    const { archive, build, browser, packages } = await preparePackages();

    logger.info(packages.length, "descriptors and public interface exports verified");

    await Promise.all(
      [build, browser].map(async (lock) => {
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
