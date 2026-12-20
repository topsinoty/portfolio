import { comparePaths, messageOf, sequence } from "../../foundation/src/index.ts";
import { memoryBase } from "./base.ts";
import {
  absolute,
  baseTree,
  differences,
  edit,
  hydrate,
  info,
  list,
  read,
  type Tree,
} from "./tree.ts";
import type {
  Base,
  Edit,
  FsAdapter,
  FsSnapshot,
  FsTransaction,
  OverlayOptions,
  Selection,
} from "./types.ts";

function copyEdit(item: Edit): Edit {
  return item.type === "write"
    ? {
        ...item,
        value: new Uint8Array(item.value),
      }
    : { ...item };
}

function paths(tree: Tree, include: Selection = () => true) {
  return tree
    .keys()
    .filter((path) => tree.get(path)?.type === "file" && include(path))
    .toArray()
    .toSorted(comparePaths);
}

async function freeze(
  tree: Tree,
  base: Base,
  revision: number,
  include: Selection,
): Promise<FsSnapshot> {
  const selected = paths(tree, include);

  const entries = await Promise.all(
    selected.map(async (path): Promise<[string, Uint8Array]> => [
      path,
      await read(tree, base, path),
    ]),
  );

  return immutableSnapshot(revision, entries);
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

function transaction(snapshot: FsSnapshot, commit: FsAdapter["commit"]): FsTransaction {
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

export function createOverlay(base: Base, options: OverlayOptions = {}): FsAdapter {
  const original = baseTree(base);
  let revision = options.revision ?? 0;
  let current = hydrate(original, options.changes ?? []);
  const history = new Map([[revision, current]]);
  let isSaving = false;
  let fault: string | undefined;

  async function commit(expected: number, edits: ReadonlyArray<Edit>): Promise<number> {
    if (options.readOnly) {
      throw new Error("READ_ONLY");
    }

    if (isSaving) {
      throw new Error("REVISION_LOCKED");
    }

    if (revision !== expected) {
      throw new Error("REVISION_CONFLICT");
    }

    if (edits.length === 0) {
      return revision;
    }

    const frozen = edits.map((item) => copyEdit(item));
    const pending = new Map(current);

    isSaving = true;

    try {
      await sequence(frozen, (item) => edit(pending, original, base, item));

      const next = revision + 1;

      try {
        await options.persist?.(revision, next, differences(pending, original));
      } catch (error) {
        fault = messageOf(error);
        throw error;
      }

      fault = "";
      revision = next;
      current = pending;
      history.set(next, current);

      return revision;
    } finally {
      isSaving = false;
    }
  }

  function atRevision(at: number) {
    const tree = history.get(at);

    if (!tree) {
      throw new Error("REVISION_NOT_FOUND");
    }

    return tree;
  }

  async function snapshot(at = revision, include: Selection = () => true): Promise<FsSnapshot> {
    return freeze(atRevision(at), base, at, include);
  }

  return {
    commit,
    snapshot,
    paths: (at = revision) => Promise.try(() => paths(atRevision(at))),
    read: (path) => read(current, base, path),
    write: (path, value) =>
      commit(revision, [
        {
          path,
          value,
          type: "write",
        },
      ]),
    mkdir: (path) =>
      commit(revision, [
        {
          path,
          type: "mkdir",
        },
      ]),
    remove: (path) =>
      commit(revision, [
        {
          path,
          type: "remove",
        },
      ]),
    rename: (path, to) =>
      commit(revision, [
        {
          path,
          to,
          type: "rename",
        },
      ]),
    list: (path) => Promise.try(list, current, path),
    stat: (path) => Promise.try(info, current, path),
    changes: () => differences(current, original),
    async begin(at = revision) {
      return transaction(await snapshot(at), commit);
    },
    status() {
      const freeBytes = options.freeBytes?.();

      return {
        revision,
        backend: options.backend ?? "memory",
        readOnly: options.readOnly ?? false,
        ...(options.reason && { reason: options.reason }),
        ...(fault && { error: fault }),
        ...(freeBytes !== undefined && { freeBytes }),
      };
    },
  };
}

export function createFs(initial: Readonly<Record<string, Uint8Array>> = {}): FsAdapter {
  const files = new Map(Object.entries(initial));

  return createOverlay(memoryBase(files));
}
