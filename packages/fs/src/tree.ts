import { missing } from "./missing.ts";
import {
  sequence,
  comparePaths,
  isWithin,
  nameOf,
  normalize,
  parentOf,
} from "../../foundation/src/index.ts";
import type { Base, DirectoryEntry, Edit, FileInfo, StoredChange } from "./types.ts";

interface Directory {
  readonly type: "directory";
  readonly size: 0;
}
interface File {
  readonly type: "file";
  readonly size: number;
  readonly value?: Uint8Array;
}
export type Tree = Map<string, Directory | File>;

const folder: Directory = Object.freeze({
  type: "directory",
  size: 0,
});

export function absolute(input: string): string {
  if (!input.startsWith("/")) {
    throw new Error("INVALID_PATH");
  }

  return normalize(input);
}

function directory(tree: Tree, path: string): void {
  let current = "/";
  const parts = path.split("/").filter(Boolean);

  for (const name of parts) {
    current = (current === "/" ? "/" : `${current}/`) + name;

    if (tree.get(current)?.type === "file") {
      throw new Error("NOT_DIRECTORY");
    }

    tree.set(current, folder);
  }
}

export function baseTree(base: Base): Tree {
  const tree: Tree = new Map([["/", folder]]);
  const directories = base.directories ?? [];

  for (const path of directories) {
    directory(tree, absolute(path));
  }

  for (const { path, size } of base.index) {
    if (absolute(path) !== path || tree.has(path) || !Number.isSafeInteger(size) || size < 0) {
      throw new Error(`INVALID_INDEX: ${path}`);
    }

    directory(tree, parentOf(path));

    tree.set(path, {
      size,
      type: "file",
    });
  }

  return tree;
}

export function info(tree: Tree, path: string): FileInfo | typeof missing {
  const item = tree.get(absolute(path));

  return item
    ? {
        type: item.type,
        size: item.size,
      }
    : missing;
}

export async function read(tree: Tree, base: Base, key: string): Promise<Uint8Array> {
  const path = absolute(key);
  const item = tree.get(path);

  if (!item) {
    throw new Error("NOT_FOUND");
  }

  if (item.type === "directory") {
    throw new Error("IS_DIRECTORY");
  }

  const value = item.value ?? (await base.read(path));

  if (item.size !== value.byteLength) {
    throw new Error("SIZE_MISMATCH");
  }

  return new Uint8Array(value);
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

export function list(tree: Tree, key: string): Array<DirectoryEntry> {
  const path = absolute(key);
  const item = tree.get(path);

  if (!item) {
    throw new Error("NOT_FOUND");
  }

  if (item.type !== "directory") {
    throw new Error("NOT_DIRECTORY");
  }

  const entries: Array<DirectoryEntry> = [];

  for (const [child, node] of tree) {
    if (child !== "/" && parentOf(child) === path) {
      entries.push({
        name: nameOf(child),
        type: node.type,
        size: node.size,
      });
    }
  }

  return entries.toSorted(compareNames);
}

function write(tree: Tree, path: string, value: Uint8Array): void {
  if (tree.get(path)?.type === "directory") {
    throw new Error("IS_DIRECTORY");
  }

  directory(tree, parentOf(path));

  tree.set(path, {
    type: "file",
    size: value.byteLength,
    value: new Uint8Array(value),
  });
}

function remove(tree: Tree, path: string): void {
  const item = tree.get(path);

  if (!item) {
    throw new Error("NOT_FOUND");
  }

  if (item.type === "directory" && list(tree, path).length > 0) {
    throw new Error("NOT_EMPTY");
  }

  tree.delete(path);
}

async function rename(tree: Tree, base: Base, from: string, to: string): Promise<void> {
  if (!tree.has(from)) {
    throw new Error("NOT_FOUND");
  }

  if (isWithin(to, from) || tree.has(to)) {
    throw new Error("INVALID_RENAME");
  }

  directory(tree, parentOf(to));

  const paths = tree
    .keys()
    .filter((key) => isWithin(key, from))
    .toArray();

  await sequence(paths, async (path) => {
    const destination = to + path.slice(from.length);

    if (tree.get(path)?.type === "directory") {
      directory(tree, destination);
    } else {
      write(tree, destination, await read(tree, base, path));
    }

    tree.delete(path);
  });
}

function restore(tree: Tree, original: Tree, path: string) {
  for (const name of tree.keys()) {
    if (isWithin(name, path)) {
      tree.delete(name);
    }
  }

  const selected = original.entries().filter(([name]) => isWithin(name, path));

  for (const [name, node] of selected) {
    directory(tree, parentOf(name));
    tree.set(name, node);
  }
}

export async function edit(tree: Tree, original: Tree, base: Base, change: Edit): Promise<void> {
  const path = absolute(change.path);

  if (path === "/") {
    throw new Error("ROOT_DIRECTORY");
  }

  switch (change.type) {
    case "write": {
      write(tree, path, change.value);

      return;
    }

    case "remove": {
      remove(tree, path);

      return;
    }

    case "mkdir": {
      if (tree.has(path)) {
        throw new Error("ALREADY_EXISTS");
      }

      directory(tree, path);

      return;
    }

    case "rename": {
      await rename(tree, base, path, absolute(change.to));

      return;
    }

    case "restore": {
      restore(tree, original, path);
    }
  }
}

function storedBytes(item: File) {
  if (!item.value) {
    throw new Error("INVALID_OVERLAY");
  }

  return new Uint8Array(item.value);
}

export function differences(tree: Tree, original: Tree): Array<StoredChange> {
  const changes: Array<StoredChange> = [];

  for (const path of original.keys()) {
    if (!tree.has(path)) {
      changes.push({
        path,
        type: "remove",
      });
    }
  }

  const changed = tree.entries().filter(([path, item]) => item !== original.get(path));

  for (const [path, item] of changed) {
    changes.push(
      item.type === "directory"
        ? {
            path,
            type: "mkdir",
          }
        : {
            path,
            type: "write",
            value: storedBytes(item),
          },
    );
  }

  return changes.toSorted((a, b) => comparePaths(a.path, b.path));
}

function applyChange(tree: Tree, change: StoredChange) {
  switch (change.type) {
    case "mkdir": {
      directory(tree, change.path);

      return;
    }

    case "write": {
      write(tree, change.path, change.value);

      return;
    }

    case "remove": {
      return;
    }
  }
}

export function hydrate(original: Tree, changes: ReadonlyArray<StoredChange>): Tree {
  const tree = new Map(original);
  const seen = new Set<string>();

  for (const change of changes) {
    const path = absolute(change.path);

    if (path === "/" || seen.has(path) || path !== change.path) {
      throw new Error("INVALID_OVERLAY");
    }

    seen.add(path);
    tree.delete(path);
  }

  for (const change of changes) {
    applyChange(tree, change);
  }

  for (const path of tree.keys()) {
    if (tree.get(parentOf(path))?.type !== "directory") {
      throw new Error("INVALID_OVERLAY");
    }
  }

  return tree;
}
