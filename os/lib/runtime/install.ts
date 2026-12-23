import { check } from "@packages/checker";
import { parse as parseModule } from "es-module-lexer/js";
import { decode, encode, fileOf, readChecked, readLimited, type Files } from "~/lib/runtime/core";
import { catalog, describe, entryOf, unpack } from "~/lib/runtime/packages";
import { componentModule, type Transpiler } from "~/lib/runtime/transpile";
import {
  acceptRelease,
  parseDefinition,
  pkgm,
  type Descriptor,
  type Source,
} from "~/lib/runtime/pkgm";

export interface PackageIO {
  download(address: string): Promise<Response>;
  definition(name: string): Promise<string>;
  interfaces(): Promise<Array<[string, string]>>;
  transpiler(): Promise<Transpiler>;
}

const recordLimit = 65_536;

async function checkComponent(item: Descriptor, bytes: Uint8Array, io: PackageIO) {
  const request = {
    bytes,
    interfaces: await io.interfaces(),
    provides: [...item.provides],
    granted: [...(item.requires ?? []), ...(item.uses ?? [])],
  };

  const [effect] = check.Instance.create().step({
    tag: "check",
    val: request,
  });

  if (effect?.tag !== "checked") {
    throw new Error(`${item.id}: ${effect?.tag === "refused" ? effect.val : "NOT_CHECKED"}`);
  }
}

export async function checkPackage(item: Descriptor, files: Files, io: PackageIO): Promise<void> {
  const entry = fileOf(files, item.entry);
  const requires = item.requires ?? [];
  const contracts = [...item.provides, ...requires, ...(item.uses ?? [])];

  const definitions = await Promise.all(
    contracts.map(async (name) => parseDefinition(name, await io.definition(name))),
  );

  if (item.format === "component") {
    await checkComponent(item, entry, io);

    return;
  }

  if (item.format !== "js-module") {
    return;
  }

  const [found, exported] = parseModule(decode(entry));
  const names = new Set(exported.map((record) => ("name" in record ? record.name : "")));

  for (const [index, contract] of contracts.entries()) {
    const missing = definitions[index]?.exports.find((name) => !names.has(name));

    if (missing !== undefined && item.provides.includes(contract)) {
      throw new Error(`${item.id}: ${contract} requires export ${missing}`);
    }
  }

  const isAllowed = pkgm(
    {
      tag: "check-imports",
      val: {
        declared: requires.map((name) => `topsi:${name}`),
        actual: found
          .filter((record) => record.type !== "import-meta")
          .map((record) => record.specifier ?? ""),
      },
    },
    "imports-allowed",
  );

  if (!isAllowed) {
    throw new Error(`${item.id}: imports outside ${requires.join(", ") || "nothing"}`);
  }
}

export async function fetchPackage(id: string, source: Source, address: string, io: PackageIO) {
  const text = decode(await readLimited(await io.download(address), recordLimit));
  const release = acceptRelease(id, source, text);
  const archive = await readChecked(await io.download(release.url), release);
  const files = unpack(archive);
  const entry = catalog(release, describe(files));

  await checkPackage(entry, files, io);

  return {
    entry,
    archive,
  };
}

export async function runnable(
  item: Pick<Descriptor, "entry" | "format">,
  archive: Uint8Array,
  io: Pick<PackageIO, "transpiler">,
): Promise<Uint8Array> {
  const entry = entryOf(item, archive);

  return item.format === "component"
    ? encode(componentModule(await io.transpiler(), entry))
    : entry;
}
