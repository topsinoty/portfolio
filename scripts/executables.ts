import { decode, encode, type Files } from "~/lib/runtime/core";
import { runnable } from "~/lib/runtime/install";
import { buildArchive, type ArchiveEntry } from "~/lib/runtime/compile";
import type { Lock } from "~/lib/runtime/pkgm";
import { bundle } from "@scripts/pkgm";

type Bundle = Omit<ArchiveEntry, "source">;

export async function archiveSystem(
  lock: Lock,
  artifacts: Files,
  installs: ReadonlySet<string>,
  entries: ReadonlyArray<Bundle>,
) {
  const packages = lock.packages.map((item) => {
    const bytes = artifacts.get(item.id);

    if (!bytes) {
      throw new Error(`MISSING_PACKAGE: ${item.id}`);
    }

    const { id, version, provides } = item;

    return { id, version, provides, install: installs.has(id), source: decode(runnable(bytes)) };
  });
  const modules = ["@modules/*"];
  const libraries = entries
    .map((entry) => entry.library)
    .filter((library) => library !== undefined);
  const bundled = await Promise.all(
    entries.map(async (entry) => {
      const external = entry.library ? modules : [...modules, ...libraries];
      const source = decode(await bundle(`os${entry.path}`, { alias: {}, external }));

      return { ...entry, source };
    }),
  );
  const { archive, records } = buildArchive(packages, bundled);

  return {
    archive,
    records: new Map(records.map(([label, text]): [string, Uint8Array] => [label, encode(text)])),
  };
}
