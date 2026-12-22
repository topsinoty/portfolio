import type { Link } from "~/usr/lib/runtime/core";
import { link } from "~/usr/lib/runtime/core/port";
import {
  createOverlay,
  fileMethods,
  type Base,
  type FileSystem,
  type FsStatus,
  type StoredChange,
} from "~/usr/lib/runtime/filesystem";
import type { Storage } from "~/usr/lib/runtime/storage";

export async function mountFiles(
  storage: Link<Storage>,
  home: string,
  changed: (status: FsStatus) => void,
) {
  const { index, status, changes, manifest, options } = await storage.call("mount");

  const base: Base = {
    index,
    directories: [home],
    read: async (path) => storage.call("read", path),
  };

  let free = status.freeBytes;

  const overlay = createOverlay(base, {
    ...status,
    changes,
    freeBytes: () => free,
    async persist(expected, revision, items) {
      free = await storage.call("save", expected, revision, items);
    },
  });

  let pending: Promise<unknown> = Promise.resolve();

  function mutation<P extends Array<unknown>>(edit: (...parameters: P) => Promise<number>) {
    return async (...parameters: P) => {
      const previous = pending;

      const operation = async () => {
        try {
          await previous;
        } catch {
          await Promise.resolve();
        }

        try {
          return await edit(...parameters);
        } finally {
          changed(overlay.status());
        }
      };

      const result = operation();

      pending = result;

      return result;
    };
  }

  const fs: FileSystem = {
    read: async (path) => overlay.read(path),
    stat: async (path) => overlay.stat(path),
    list: async (path) => overlay.list(path),
    paths: async (at) => overlay.paths(at),
    status: () => overlay.status(),
    snapshot: async (at, include) => overlay.snapshot(at, include),
    write: mutation(async (path: string, value: Uint8Array) => overlay.write(path, value)),
    commit: mutation(async (at: number, edits: Parameters<FileSystem["commit"]>[1]) =>
      overlay.commit(at, edits),
    ),
    mkdir: mutation(async (path: string) => overlay.mkdir(path)),
    rename: mutation(async (from: string, to: string) => overlay.rename(from, to)),
    remove: mutation(async (path: string) => overlay.remove(path)),
  };

  const reset = mutation(async (expected: ReadonlyArray<StoredChange>, ignored: string) =>
    overlay.reset(expected, ignored),
  );

  return {
    fs,
    workspace: () => ({
      ...overlay.status(),
      baseRelease: manifest.releaseId,
      changes: overlay.changes().length,
    }),
    options: () => options,
    client() {
      const { port1, port2 } = new MessageChannel();

      link(port1).expose({
        ...fileMethods(fs),
        changes: () => ({
          revision: overlay.status().revision,
          changes: overlay.changes(),
        }),
        reset,
      });

      return port2;
    },
  };
}
