import { identity, logger, run } from "@scripts/core";
import { publish } from "@scripts/emit";
import { preparePackages, releasePackage } from "@scripts/pkgm";
import { localOrigins, localServices, startOrigins } from "@scripts/site-worker";
import { buildSite, folder, runLine } from "@scripts/index";
import { writeContracts } from "@scripts/contracts";
import { check } from "@scripts/check";
import { buildExamples } from "@scripts/examples";
import { archiveOnly, install } from "~/lib/runtime/pkgm";

const [action = "", first = ""] = process.argv.slice(2);

async function serve() {
  const services = localServices(await folder("dist"));

  await startOrigins(services.handlers);
  logger.info(`CV available at ${localOrigins.site}`);
}

async function validate() {
  const { archive, build: buildLock, boot, packages } = await preparePackages();

  logger.info(packages.length, "descriptors and public interface exports verified");

  for (const lock of [buildLock, boot]) {
    const result = await install(lock, archive, archiveOnly);

    logger.info(lock.kind, result.artifacts.size, "verified artifacts");
  }
}

async function build() {
  const { releaseId, files } = await buildSite(await identity(), process.env);

  await publish("dist", files);
  logger.info("Built release", releaseId, "with", files.size, "files");
}

const node = async (file: string) => run("node", ["--import", "./config/modules.ts", file]);

const suites: Readonly<Record<string, () => Promise<unknown>>> = {
  examples: async () => {
    await buildExamples();
    await node("test/examples.ts");
  },
  system: async () => {
    await buildExamples();
    await node("test/system.ts");
  },
  storage: async () => node("test/storage.ts"),
  site: async () => node("test/site.ts"),
  external: async () => run("python3", ["scripts/links.py", "--online"]),
};

const commands: Readonly<Record<string, () => Promise<unknown>>> = {
  build,
  dev: async () => {
    await build();
    await serve();
  },
  start: serve,
  sh: async () => {
    process.exitCode = await runLine("os", first, process.stdout);
  },
  package: async () => {
    await publish("build/package", await releasePackage(first));
  },
  contracts: async () => {
    await writeContracts();
  },
  check: async () => {
    await check();
    await validate();
  },
  test: async () => {
    const chosen = first === "" ? Object.keys(suites) : [first];

    for (const name of chosen) {
      const suite = suites[name];

      if (!suite) {
        throw new Error(`Unknown suite ${name}, one of ${Object.keys(suites).join(", ")}`);
      }

      await suite();
    }
  },
};

const command = commands[action];

if (!command) {
  throw new Error(`Unknown command ${action}, e.g. pnpm sh "ls /"`);
}

await command();
