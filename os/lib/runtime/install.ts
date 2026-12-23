import { check } from "@packages/checker";
import { decode, encode, fileOf, readChecked, readLimited, type Files } from "~/lib/runtime/core";
import { catalog, describe, entryOf, unpack } from "~/lib/runtime/packages";
import { componentModule, type Transpiler } from "~/lib/runtime/transpile";
import { acceptRelease, type Descriptor, type Source } from "~/lib/runtime/pkgm";

export interface PackageIO {
  download(address: string): Promise<Response>;
  interfaces(): Promise<Array<[string, string]>>;
  transpiler(): Promise<Transpiler>;
}

const recordLimit = 65_536;

export async function checkPackage(item: Descriptor, files: Files, io: PackageIO): Promise<void> {
  const request = {
    bytes: fileOf(files, item.entry),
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
  item: Pick<Descriptor, "entry">,
  archive: Uint8Array,
  io: Pick<PackageIO, "transpiler">,
): Promise<Uint8Array> {
  return encode(componentModule(await io.transpiler(), entryOf(item, archive)));
}
