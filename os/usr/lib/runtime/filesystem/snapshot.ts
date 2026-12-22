import { normalize, compareNames as compareNamesInRust } from "~/usr/lib/runtime/core";
import type { DirectoryEntry, FsSnapshot } from "~/usr/lib/runtime/filesystem/types";

export function absolute(input: string): string {
  if (!input.startsWith("/")) {
    throw new Error("INVALID_PATH");
  }

  return normalize(input);
}

export function compareNames(a: DirectoryEntry, b: DirectoryEntry): number {
  return compareNamesInRust(a.name, b.name);
}

export function immutableSnapshot(
  revision: number,
  entries: ReturnType<FsSnapshot["entries"]>,
): FsSnapshot {
  const files = new Map(entries);

  const snapshot: FsSnapshot = {
    revision,
    read(path) {
      const value = files.get(absolute(path));

      return value ? new Uint8Array(value) : undefined;
    },
    entries: () =>
      [...files].map(([path, value]): [string, Uint8Array] => [path, new Uint8Array(value)]),
  };

  return Object.freeze(snapshot);
}
