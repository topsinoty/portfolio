import { readFile } from "node:fs/promises";
import { parse } from "smol-toml";
import {
  canonicalBytes,
  comparePaths,
  checked,
  fingerprint,
  sequence,
} from "~/usr/lib/runtime/core";
import {
  packageKey,
  parseCatalog,
  parseMetadata,
  resolveLock,
  verifyLock,
  type CatalogEntry,
  type Descriptor,
  type Distro,
} from "~/usr/lib/runtime/pkgm";
import { compilePackage, descriptors } from "~/boot/node/pkgm/compile";

const catalogPath = "os/etc/catalog.json";
const repository = "topsinoty/portfolio";
const installed = "node_modules/@packages";

export async function publishedEntry(
  item: Descriptor,
  bytes: Uint8Array,
  commit: string,
): Promise<CatalogEntry> {
  const tag = `package-${packageKey(item)}`;

  return {
    ...item,
    commit,
    url: `https://github.com/${repository}/releases/download/${tag}/package.bin`,
    repo: repository,
    ...(await fingerprint(bytes)),
  };
}

export async function installedArtifact(item: CatalogEntry, directory = installed) {
  const bytes = await readFile(`${directory}/${item.id}/index.js`);

  return checked(bytes, item);
}

async function release(id: string, local: ReadonlyArray<Descriptor>) {
  if (local.some((item) => item.id === id)) {
    throw new Error(`Package is both local and sourced: ${id}`);
  }

  const entry = parseMetadata(
    "catalogEntry",
    JSON.parse(await readFile(`${installed}/${id}/release.json`, "utf8")),
  );

  if (entry.id !== id) {
    throw new Error(`Source for ${id} describes ${entry.id}`);
  }

  return entry;
}

async function sources(distro: Distro, commits?: Readonly<Record<string, string>>) {
  const text = await readFile(catalogPath, "utf8");
  const catalog = parseCatalog(JSON.parse(text));
  const local = await descriptors();
  const ids = Object.keys(distro.sources ?? {});
  const external = await Promise.all(ids.map(async (id) => release(id, local)));
  const all = [...local, ...external];
  const archive = new Map<string, Uint8Array>();

  const compiled = await Promise.all(
    local.map(async (item) => {
      const pinned = catalog.find((candidate) => packageKey(candidate) === packageKey(item));
      const commit = commits ? commits[item.id] : pinned?.commit;

      if (!commit) {
        throw new Error(`Unlisted package: ${item.id}. Commit the package and run pnpm lock.`);
      }

      const bytes = await compilePackage(item, all);
      const entry = await publishedEntry(item, bytes, commit);

      archive.set(entry.sha256, bytes);

      return entry;
    }),
  );

  const packages = [...compiled, ...external].toSorted((a, b) =>
    comparePaths(packageKey(a), packageKey(b)),
  );

  return {
    packages,
    archive,
  };
}

export async function resolvePackages(commits?: Readonly<Record<string, string>>) {
  const source = await readFile("os/etc/distro.toml", "utf8");
  const distro = parseMetadata("distro", parse(source));
  const { packages, archive } = await sources(distro, commits);
  const build = resolveLock("build", distro, packages);
  const browser = resolveLock("browser", distro, packages);

  await sequence([...build.packages, ...browser.packages], async (item) => {
    if (!archive.has(item.sha256)) {
      archive.set(item.sha256, await installedArtifact(item));
    }
  });

  return {
    packages,
    build,
    browser,
    archive,
    pins: new Map([
      ["/catalog.json", canonicalBytes({ packages })],
      ["/build.lock", canonicalBytes(build)],
      ["/packages.lock", canonicalBytes(browser)],
    ]),
  };
}

export async function preparePackages() {
  const { packages, build, browser, archive, pins } = await resolvePackages();
  const actual = await readFile(catalogPath);

  if (!actual.equals(pins.get("/catalog.json") ?? new Uint8Array())) {
    throw new Error("Stale catalog. Run pnpm lock after committing package changes.");
  }

  verifyLock(await readFile("os/etc/build.lock"), build);
  const browserLock = await readFile("os/etc/packages.lock");

  if (browserLock.byteLength === 0) {
    return {
      packages,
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
    packages,
    archive,
    build,
    browser,
  };
}
