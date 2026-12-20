import { comparePaths, messageOf } from '../../foundation/src/index.ts';
import { memoryBase } from './base.ts';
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
} from './tree.ts';
import type {
  Base,
  Edit,
  FsAdapter,
  FsSnapshot,
  FsTransaction,
  OverlayOptions,
  Selection,
} from './types.ts';

function copyEdit(item: Edit): Edit {
  return item.type === 'write' ? { ...item, value: new Uint8Array(item.value) } : { ...item };
}
async function freeze(
  tree: Tree,
  base: Base,
  revision: number,
  include: Selection,
): Promise<FsSnapshot> {
  const selected = tree
    .keys()
    .filter((path) => tree.get(path)?.type === 'file' && include(path))
    .toArray()
    .toSorted(comparePaths);
  const files = new Map<string, Uint8Array>();
  for (const path of selected) {
    files.set(path, await read(tree, base, path));
  }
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
function transaction(snapshot: FsSnapshot, commit: FsAdapter['commit']): FsTransaction {
  const edits: Edit[] = [];
  const files = new Map(snapshot.entries());
  return {
    baseRevision: snapshot.revision,
    read: (path) => files.get(absolute(path))?.slice(),
    write(path, value) {
      const key = absolute(path);
      const copy = new Uint8Array(value);
      edits.push({ type: 'write', path: key, value: copy });
      files.set(key, copy);
    },
    remove(path) {
      const key = absolute(path);
      edits.push({ type: 'remove', path: key });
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
  async function commit(expected: number, edits: readonly Edit[]): Promise<number> {
    if (options.readOnly) {
      throw new Error('READ_ONLY');
    }
    if (isSaving) {
      throw new Error('REVISION_LOCKED');
    }
    if (revision !== expected) {
      throw new Error('REVISION_CONFLICT');
    }
    if (edits.length === 0) {
      return revision;
    }
    const frozen = edits.map((item) => copyEdit(item));
    const pending = new Map(current);
    isSaving = true;
    try {
      for (const item of frozen) {
        await edit(pending, original, base, item);
      }
      const next = revision + 1;
      try {
        await options.persist?.(revision, next, differences(pending, original));
      } catch (error) {
        fault = messageOf(error);
        throw error;
      }
      fault = undefined;
      revision = next;
      current = pending;
      history.set(next, current);
      return revision;
    } finally {
      isSaving = false;
    }
  }
  function snapshot(at = revision, include: Selection = () => true): Promise<FsSnapshot> {
    const tree = history.get(at);
    return tree ? freeze(tree, base, at, include) : Promise.reject(new Error('REVISION_NOT_FOUND'));
  }
  return {
    commit,
    snapshot,
    read: (path) => read(current, base, path),
    write: (path, value) => commit(revision, [{ type: 'write', path, value }]),
    mkdir: (path) => commit(revision, [{ type: 'mkdir', path }]),
    remove: (path) => commit(revision, [{ type: 'remove', path }]),
    rename: (path, to) => commit(revision, [{ type: 'rename', path, to }]),
    list: (path) => Promise.try(list, current, path),
    stat: (path) => Promise.try(info, current, path),
    changes: () => differences(current, original),
    async begin(at = revision) {
      return transaction(await snapshot(at), commit);
    },
    status() {
      const freeBytes = options.freeBytes?.();
      return {
        backend: options.backend ?? 'memory',
        revision,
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
