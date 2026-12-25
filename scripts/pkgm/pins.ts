import { readFile } from "node:fs/promises";
import * as z from "zod/mini";
import { parse } from "smol-toml";
import { canonicalBytes, comparePaths, decode, encode } from "~/lib/runtime/core";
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
import { fetchPackage } from "~/lib/runtime/install";
import { compilePackage, descriptors, nodeIO } from "@scripts/pkgm/compile";
import { installPackages } from "@scripts/pkgm/network";
import { generate } from "@scripts/emit";

const metaPath = "os/var/lib/pkgm/meta.json";
const repository = "topsinoty/portfolio";

function pinBytes(value: unknown) {
  const sorted: unknown = JSON.parse(decode(canonicalBytes(value)));

  return encode(`${JSON.stringify(sorted, undefined, 2)}\n`);
}

export function publishedEntry(item: Descriptor): CatalogEntry {
  const tag = `package-${packageKey(item)}`;

  return {
    ...item,
    url: `https://github.com/${repository}/releases/download/${tag}/${item.id}.wasm`,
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

  return fetchPackage(source, address, nodeIO, id);
}

async function sources(wanted: Packages, resolution: Resolution) {
  const text = await readFile(metaPath, "utf8");
  const catalog = parseMeta(JSON.parse(text));
  const local = await descriptors();
  const sourced = wanted.sources ?? [];
  const both = sourced.find(([id]) => local.some((item) => item.id === id));

  if (both) {
    throw new Error(`Package is both local and sourced: ${both[0]}`);
  }

  const fetched = await Promise.all(
    sourced.map(async ([id, source]) => release(id, source.val, catalog, resolution)),
  );

  const external = fetched.map(({ entry }) => entry);

  const archive = new Map(
    fetched.flatMap((item) => ("wasm" in item ? [[item.entry.id, item.wasm]] : [])),
  );

  const compiled = await Promise.all(
    local.map(async (item) => {
      const entry = publishedEntry(item);

      archive.set(entry.id, await compilePackage(item));

      return entry;
    }),
  );

  const packages = [...compiled, ...external].toSorted((a, b) =>
    comparePaths(packageKey(a), packageKey(b)),
  );

  return { packages, archive, external };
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
    const { pins } = await resolvePackages(z.enum(["lock", "update"]).parse(resolution));

    await generate("os/var/lib/pkgm", pins, { isWritten: true });
  }
}
