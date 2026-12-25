import * as z from "zod/mini";
import { identity, logger, run } from "@scripts/core";
import { generate, publish } from "@scripts/emit";
import { preparePackages, resolvePackages } from "@scripts/pkgm";
import { buildWasm } from "@scripts/wasm";

const [action = "", first = ""] = process.argv.slice(2);

async function serve() {
  const { localOrigins, localServices, startOrigins } = await import("@scripts/site-worker");
  const { folder } = await import("@scripts/index");
  const services = localServices(await folder("dist"));

  await startOrigins(services.handlers);
  logger.info(`CV available at ${localOrigins.site}`);
}

async function validate() {
  const { archiveOnly, install } = await import("~/lib/runtime/pkgm");
  const { archive, build: buildLock, boot, packages } = await preparePackages();

  logger.info(packages.length, "descriptors and public interface exports verified");

  for (const lock of [buildLock, boot]) {
    const result = await install(lock, archive, archiveOnly);

    logger.info(lock.kind, result.artifacts.size, "verified artifacts");
  }
}

async function build() {
  const { buildSite } = await import("@scripts/index");
  const { releaseId, files } = await buildSite(await identity(), process.env);

  await publish("dist", files);
  logger.info("Built release", releaseId, "with", files.size, "files");
}

const commands: Readonly<Record<string, () => Promise<unknown>>> = {
  build,
  dev: async () => {
    await build();
    await serve();
  },
  start: serve,
  sh: async () => {
    const { runLine } = await import("@scripts/index");

    process.exitCode = await runLine("os", first, process.stdout);
  },
  package: async () => {
    const { releasePackage } = await import("@scripts/pkgm");

    await publish("build/package", await releasePackage(first));
  },
  contracts: async () => {
    const { writeContracts } = await import("@scripts/contracts");

    await writeContracts();
  },
  lock: async () => {
    const resolution = z.enum(["lock", "update"]).parse(first || "lock");

    const { pins } = await resolvePackages(resolution);

    await generate("os/var/lib/pkgm", pins, { isWritten: true });
  },
  validate,
  check: async () => {
    const { check } = await import("@scripts/check");

    await check();
    await validate();
  },
  examples: async () => {
    const { buildExamples } = await import("@scripts/examples");

    await buildExamples();
    await run("node", ["--import", "./config/modules.ts", "test/examples.ts"]);
  },
  system: async () => {
    const { buildExamples } = await import("@scripts/examples");

    await buildExamples();
    await run("node", ["--import", "./config/modules.ts", "test/system.ts"]);
  },
  storage: async () => run("node", ["--import", "./config/modules.ts", "test/storage.ts"]),
  site: async () => run("node", ["--import", "./config/modules.ts", "test/site.ts"]),
};

const command = commands[action];

if (!command) {
  throw new Error(`Unknown command ${action}, e.g. pnpm sh "ls /"`);
}

await buildWasm();

if (action !== "lock") {
  await preparePackages();
}

await command();
