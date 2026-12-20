import { readFile, writeFile } from "node:fs/promises";
import { format, resolveConfig } from "prettier";
import { parse, stringify } from "smol-toml";
import { fingerprint, type Files } from "../../packages/core/src/index.ts";
import {
  catalogSchema,
  distributionSchema,
  lockBytes,
  packageKey,
  resolveLock,
  verifyLock,
  type CatalogEntry,
  type Descriptor,
  type Lock,
} from "../../packages/pkgm/src/index.ts";
import { compilePackage, descriptors } from "./compile.ts";
import { git } from "./git.ts";

const catalogPath = "os/etc/catalog.toml";

export const repository = "topsinoty/portfolio";

export async function publishedEntry(
  item: Descriptor,
  bytes: Uint8Array,
  commit: string,
): Promise<CatalogEntry> {
  const file = await fingerprint(bytes);
  const tag = `package-${packageKey(item)}`;
  const url = `https://github.com/${repository}/releases/download/${tag}/package.bin`;

  return {
    ...item,
    commit,
    url,
    repo: repository,
    ...file,
  };
}

async function catalogText(packages: Array<CatalogEntry>): Promise<string> {
  const options = await resolveConfig(catalogPath);

  return format(stringify({ packages }), {
    ...options,
    filepath: catalogPath,
  });
}

async function fromSources(
  shouldWrite: boolean,
): Promise<{ packages: Array<CatalogEntry>; archive: Files }> {
  const catalog = shouldWrite
    ? []
    : catalogSchema.parse(parse(await readFile(catalogPath, "utf8"))).packages;

  const all = await descriptors();
  const archive = new Map<string, Uint8Array>();

  const packages = await Promise.all(
    all.map(async (item) => {
      const pinned = catalog.find((candidate) => packageKey(candidate) === packageKey(item));

      if (!shouldWrite && !pinned) {
        throw new Error(`Unlisted package: ${item.id}`);
      }

      const commit =
        pinned?.commit ??
        (await git(
          "log",
          "-1",
          "--format=%H",
          "--",
          `packages/${item.id}/package.toml`,
          `packages/${item.id}/src`,
        ));

      const bytes = await compilePackage(item, all);
      const entry = await publishedEntry(item, bytes, commit);

      archive.set(entry.sha256, bytes);

      return entry;
    }),
  );

  return {
    packages,
    archive,
  };
}

export async function preparePackages(
  shouldWrite = false,
): Promise<{ archive: Files; build: Lock; browser: Lock }> {
  if (shouldWrite && (await git("status", "--porcelain", "--", "packages"))) {
    throw new Error("Commit package source before pinning Git IDs");
  }

  const { packages, archive } = await fromSources(shouldWrite);
  const source = await readFile("os/etc/distribution.toml", "utf8");
  const distribution = distributionSchema.parse(parse(source));
  const build = await resolveLock("build", distribution, packages);
  const browser = await resolveLock("browser", distribution, packages);
  const catalog = await catalogText(packages);

  if (shouldWrite) {
    await writeFile(catalogPath, catalog);
    await writeFile("os/etc/build.lock", lockBytes(build));
    await writeFile("os/etc/packages.lock", lockBytes(browser));
  }

  const actual = await readFile(catalogPath, "utf8");

  if (actual !== catalog) {
    throw new Error("Stale catalog. Run pnpm lock after committing package changes.");
  }

  verifyLock(await readFile("os/etc/build.lock"), build);
  const browserLock = await readFile("os/etc/packages.lock");

  if (browserLock.byteLength === 0) {
    return {
      archive,
      build,
      browser: {
        ...browser,
        packages: [],
        apps: [],
      },
    };
  }

  verifyLock(browserLock, browser);

  return {
    archive,
    build,
    browser,
  };
}
