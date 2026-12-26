import { readFile } from "node:fs/promises";
import * as z from "zod/mini";
import { encode } from "~/lib/runtime/core";
import { lockFolder, lockPackages, type Local, type Resolution } from "~/lib/runtime/lock";
import { parseMeta, parseMetadata, verifyLock } from "~/lib/runtime/pkgm";
import { compilePackage, descriptors, localWit, nodeIO } from "@scripts/pkgm/compile";
import { installPackages } from "@scripts/pkgm/network";
import { generate } from "@scripts/emit";

const lockPath = `os${lockFolder}`;

export async function resolvePackages(resolution: Resolution) {
  const local = await descriptors();
  const { files, fetched } = await lockPackages(
    {
      packages: await readFile("os/etc/packages.toml", "utf8"),
      meta: await readFile(`${lockPath}/meta.json`, "utf8"),
      resolution,
      local: await Promise.all(
        local.map(async (item): Promise<Local> => [item, await localWit(item)]),
      ),
    },
    nodeIO,
  );
  const text = (name: string) => files.get(`${lockFolder}/${name}`) ?? "";
  const packages = parseMeta(JSON.parse(text("meta.json")));
  const build = parseMetadata("lock", JSON.parse(text("build.lock")));
  const boot = parseMetadata("lock", JSON.parse(text("boot.lock")));
  const archive = new Map(fetched);

  for (const item of local) {
    archive.set(item.id, await compilePackage(item));
  }

  const external = packages.filter((item) => local.every(({ id }) => id !== item.id));

  await installPackages([build, boot], archive, external);

  return { packages, build, boot, archive, files };
}

export async function preparePackages() {
  const { packages, build, boot, archive, files } = await resolvePackages("pinned");
  const actual = await readFile(`${lockPath}/meta.json`, "utf8");

  if (actual !== files.get(`${lockFolder}/meta.json`)) {
    throw new Error("Stale meta.json. Run pnpm lock after committing package changes.");
  }

  verifyLock(await readFile(`${lockPath}/build.lock`), build);
  const bootLock = await readFile(`${lockPath}/boot.lock`);

  if (bootLock.byteLength === 0) {
    return { packages, archive, build, boot: { ...boot, packages: [] } };
  }

  verifyLock(bootLock, boot);

  return { packages, archive, build, boot };
}

if (import.meta.main) {
  const resolution = process.argv.slice(2).at(-1);

  if (resolution === undefined) {
    await preparePackages();
  } else {
    const { files } = await resolvePackages(z.enum(["lock", "update"]).parse(resolution));
    const pins = new Map(
      files.entries().map(([path, text]) => [path.slice(lockFolder.length), encode(text)]),
    );

    await generate(lockPath, pins, { isWritten: true });
  }
}
