import { normalize, comparePaths } from "@packages/core";
import type {
  DirectoryEntry,
  FsAdapter,
  FsSnapshot,
  FsTransaction,
  Edit,
} from "~/usr/lib/runtime/filesystem/types";

export function absolute(input: string): string {
  if (!input.startsWith("/")) {
    throw new Error("INVALID_PATH");
  }

  return normalize(input);
}

function sortKey(name: string): string {
  let index = 0;

  while (name[index] === ".") {
    index += 1;
  }

  return name.slice(index).toLowerCase();
}

export function compareNames(a: DirectoryEntry, b: DirectoryEntry): number {
  return comparePaths(sortKey(a.name), sortKey(b.name)) || comparePaths(a.name, b.name);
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

export function transaction(snapshot: FsSnapshot, commit: FsAdapter["commit"]): FsTransaction {
  const edits: Array<Edit> = [];
  const files = new Map(snapshot.entries());

  return {
    baseRevision: snapshot.revision,
    read: (path) => files.get(absolute(path))?.slice(),
    write(path, value) {
      const key = absolute(path);
      const copy = new Uint8Array(value);

      edits.push({
        type: "write",
        path: key,
        value: copy,
      });

      files.set(key, copy);
    },
    remove(path) {
      const key = absolute(path);

      edits.push({
        type: "remove",
        path: key,
      });

      files.delete(key);
    },
    commit: () => commit(snapshot.revision, edits),
  };
}
