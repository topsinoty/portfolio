import { readFile } from "node:fs/promises";
import { parse, stringify } from "smol-toml";
import { canonicalBytes, comparePaths, decode, encode, fingerprint } from "~/lib/runtime/core";
import {
  packageKey,
  parseCatalog,
  parseMetadata,
  resolveLock,
  sourceAddress,
  verifyLock,
  type CatalogEntry,
  type Descriptor,
  type Distro,
  type Source,
} from "~/lib/runtime/pkgm";
import { fetchPackage, pack } from "~/lib/runtime/packages";
import { compilePackage, descriptors, nodeIO } from "~/boot/node/pkgm/compile";
import { installPackages } from "~/boot/node/pkgm/network";

const catalogPath = "os/etc/catalog.json";
const repository = "topsinoty/portfolio";

type Commits = Readonly<Record<string, string>>;

function pinBytes(value: unknown) {
  const sorted: unknown = JSON.parse(decode(canonicalBytes(value)));

  return encode(`${JSON.stringify(sorted, undefined, 2)}\n`);
}

export async function publishedEntry(
  item: Descriptor,
  bytes: Uint8Array,
  commit: string,
): Promise<CatalogEntry> {
  const tag = `package-${packageKey(item)}`;

  return {
    ...item,
    commit,
    url: `https://github.com/${repository}/releases/download/${tag}/package.zip`,
    repo: repository,
    ...(await fingerprint(bytes)),
  };
}

export type Resolution = "pinned" | "lock" | "update";

async function release(
  id: string,
  source: Source,
  catalog: ReadonlyArray<CatalogEntry>,
  resolution: Resolution,
) {
  const pinned = resolution === "update" ? undefined : catalog.find((entry) => entry.id === id);
  const address = sourceAddress(source, pinned?.version);

  if (address === undefined && pinned) {
    return { entry: pinned };
  }

  if (address === undefined || resolution === "pinned") {
    throw new Error(`The source of ${id} changed. Run pnpm lock.`);
  }

  return fetchPackage(id, source, address, nodeIO);
}

async function sources(distro: Distro, resolution: Resolution, commits?: Commits) {
  const text = await readFile(catalogPath, "utf8");
  const catalog = parseCatalog(JSON.parse(text));
  const local = await descriptors();
  const sourced = Object.entries(distro.sources ?? {});
  const both = sourced.find(([id]) => local.some((item) => item.id === id));

  if (both) {
    throw new Error(`Package is both local and sourced: ${both[0]}`);
  }

  const fetched = await Promise.all(
    sourced.map(async ([id, source]) => release(id, source, catalog, resolution)),
  );

  const external = fetched.map(({ entry }) => entry);
  const all = [...local, ...external];

  const archive = new Map(
    fetched.flatMap((item) => ("archive" in item ? [[item.entry.sha256, item.archive]] : [])),
  );

  const compiled = await Promise.all(
    local.map(async (item) => {
      const pinned = catalog.find((candidate) => packageKey(candidate) === packageKey(item));
      const commit = commits ? commits[item.id] : pinned?.commit;

      if (!commit) {
        throw new Error(`Unlisted package: ${item.id}. Commit the package and run pnpm lock.`);
      }

      const manifest = encode(stringify(item));
      const files = new Map([[item.entry, await compilePackage(item, all)]]);
      const bytes = pack(files.set("package.toml", manifest));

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
    external,
  };
}

export async function resolvePackages(resolution: Resolution, commits?: Commits) {
  const source = await readFile("os/etc/distro.toml", "utf8");
  const distro = parseMetadata("distro", parse(source));
  const { packages, archive, external } = await sources(distro, resolution, commits);
  const build = resolveLock("build", distro, packages);
  const browser = resolveLock("browser", distro, packages);

  await installPackages([build, browser], archive, external);

  return {
    packages,
    build,
    browser,
    archive,
    pins: new Map([
      ["/catalog.json", pinBytes({ packages })],
      ["/build.lock", pinBytes(build)],
      ["/packages.lock", pinBytes(browser)],
    ]),
  };
}

export async function preparePackages() {
  const { packages, build, browser, archive, pins } = await resolvePackages("pinned");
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
