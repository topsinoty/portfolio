import { messageOf, sequence } from "@packages/core";
import { FileTree, initSync } from "../build/native.js";
import image from "../build/image.json" with { type: "json" };
import { memoryBase } from "./base.ts";
import { absolute, compareNames, immutableSnapshot, transaction } from "./snapshot.ts";
import { missing } from "./missing.ts";
import type { Base, Edit, FsAdapter, FsSnapshot, OverlayOptions, Selection } from "./types.ts";

const runtime = { isReady: false };

function revisionOf(value: number) {
  if (!Number.isSafeInteger(value) || value < 0 || value > 4_294_967_295) {
    throw new Error("INVALID_REVISION");
  }

  return value;
}

function clean(edit: Edit): Edit {
  const path = absolute(edit.path);

  return edit.type === "rename"
    ? {
        ...edit,
        path,
        to: absolute(edit.to),
      }
    : {
        ...edit,
        path,
      };
}

export function createOverlay(base: Base, options: OverlayOptions = {}): FsAdapter {
  if (!runtime.isReady) {
    initSync({ module: Uint8Array.fromBase64(image) });
    runtime.isReady = true;
  }

  const tree = new FileTree(
    [...base.index],
    [...(base.directories ?? [])],
    [...(options.changes ?? [])],
    revisionOf(options.revision ?? 0),
    options.readOnly ?? false,
  );

  let fault: string | undefined;

  async function read(key: string, revision = tree.revision) {
    const path = absolute(key);
    const local = tree.read(path, revision);

    if (local) {
      return local;
    }

    const bytes = await base.read(path);

    if (tree.stat(path, revision)?.size !== bytes.byteLength) {
      throw new Error("SIZE_MISMATCH");
    }

    return new Uint8Array(bytes);
  }

  async function commit(expected: number, edits: ReadonlyArray<Edit>): Promise<number> {
    const copies = tree.stage(
      revisionOf(expected),
      edits.map((edit) => clean(edit)),
    );

    if (edits.length === 0) {
      return tree.revision;
    }

    try {
      await sequence(copies, async ({ path, source }) => {
        tree.fill(path, await base.read(source));
      });

      await options.persist?.(expected, expected + 1, tree.changes(true));
    } catch (error) {
      tree.finish(false);
      fault = messageOf(error);
      throw error;
    }

    fault = "";

    return tree.finish(true);
  }

  async function snapshot(
    at = tree.revision,
    include: Selection = () => true,
  ): Promise<FsSnapshot> {
    const selected = tree.paths(revisionOf(at)).filter((path) => include(path));

    const entries = await Promise.all(
      selected.map(async (path): Promise<[string, Uint8Array]> => [path, await read(path, at)]),
    );

    return immutableSnapshot(at, entries);
  }

  return {
    commit,
    snapshot,
    paths: (at = tree.revision) => Promise.try(() => tree.paths(revisionOf(at))),
    read: (path) => read(path),
    write: (path, value) =>
      commit(tree.revision, [
        {
          path,
          value,
          type: "write",
        },
      ]),
    mkdir: (path) =>
      commit(tree.revision, [
        {
          path,
          type: "mkdir",
        },
      ]),
    remove: (path) =>
      commit(tree.revision, [
        {
          path,
          type: "remove",
        },
      ]),
    rename: (path, to) =>
      commit(tree.revision, [
        {
          path,
          to,
          type: "rename",
        },
      ]),

    list: (path) => Promise.try(() => tree.list(absolute(path)).toSorted(compareNames)),
    stat: (path) => Promise.try(() => tree.stat(absolute(path), tree.revision) ?? missing),
    changes: () => tree.changes(false),
    async begin(at = tree.revision) {
      return transaction(await snapshot(at), commit);
    },
    status() {
      const freeBytes = options.freeBytes?.();

      return {
        revision: tree.revision,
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
