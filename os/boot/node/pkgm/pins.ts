import { readFile } from "node:fs/promises";
import { parse, stringify } from "smol-toml";
import { canonicalBytes, comparePaths, decode, encode, fingerprint } from "~/lib/runtime/core";
import {
  packageKey,
  parseMeta,
  parseMetadata,
  resolveLock,
  sourceAddress,
  verifyLock,
  type CatalogEntry,
  type Descriptor,
  type Packages,
  type Source,
} from "~/lib/runtime/pkgm";
import { pack } from "~/lib/runtime/packages";
import { fetchPackage } from "~/lib/runtime/install";
import { compilePackage, descriptors, nodeIO } from "~/boot/node/pkgm/compile";
import { installPackages } from "~/boot/node/pkgm/network";

const metaPath = "os/var/lib/pkgm/meta.json";
const repository = "topsinoty/portfolio";

function pinBytes(value: unknown) {
  const sorted: unknown = JSON.parse(decode(canonicalBytes(value)));

  return encode(`${JSON.stringify(sorted, undefined, 2)}\n`);
}

export async function publishedEntry(item: Descriptor, bytes: Uint8Array): Promise<CatalogEntry> {
  const tag = `package-${packageKey(item)}`;

  return {
    ...item,
    url: `https://github.com/${repository}/releases/download/${tag}/package.zip`,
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

async function sources(wanted: Packages, resolution: Resolution) {
  const text = await readFile(metaPath, "utf8");
  const catalog = parseMeta(JSON.parse(text));
  const local = await descriptors();
  const sourced = Object.entries(wanted.sources ?? {});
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
      const manifest = encode(stringify(item));
      const files = new Map([[item.entry, await compilePackage(item, all)]]);
      const bytes = pack(files.set("package.toml", manifest));

      const entry = await publishedEntry(item, bytes);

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

export async function resolvePackages(resolution: Resolution) {
  const source = await readFile("os/etc/packages.toml", "utf8");
  const wanted = parseMetadata("packages", parse(source));
  const { packages, archive, external } = await sources(wanted, resolution);
  const build = resolveLock("build", wanted, packages);
  const boot = resolveLock("boot", wanted, packages);

  await installPackages([build, boot], archive, external);

  return {
    packages,
    build,
    boot,
    archive,
    pins: new Map([
      ["/meta.json", pinBytes({ packages })],
      ["/build.lock", pinBytes(build)],
      ["/boot.lock", pinBytes(boot)],
    ]),
  };
}

export async function preparePackages() {
  const { packages, build, boot, archive, pins } = await resolvePackages("pinned");
  const actual = await readFile(metaPath);

  if (!actual.equals(pins.get("/meta.json") ?? new Uint8Array())) {
    throw new Error("Stale meta.json. Run pnpm lock after committing package changes.");
  }

  verifyLock(await readFile("os/var/lib/pkgm/build.lock"), build);
  const bootLock = await readFile("os/var/lib/pkgm/boot.lock");

  if (bootLock.byteLength === 0) {
    return {
      packages,
      archive,
      build,
      boot: {
        ...boot,
        packages: [],
      },
    };
  }

  verifyLock(bootLock, boot);

  return {
    packages,
    archive,
    build,
    boot,
  };
}
