import { connect } from "~/usr/lib/runtime/filesystem/driver";
import { memoryBase } from "~/usr/lib/runtime/filesystem/base";
import { immutableSnapshot } from "~/usr/lib/runtime/filesystem/snapshot";
import { missing } from "~/usr/lib/runtime/filesystem/missing";
import type {
  Base,
  Edit,
  FsAdapter,
  FsSnapshot,
  OverlayOptions,
  Selection,
} from "~/usr/lib/runtime/filesystem/types";

export function createOverlay(base: Base, options: OverlayOptions = {}): FsAdapter {
  const {
    query,
    ask,
    beginTransaction: queryTransaction,
    transactionValue,
    transactionChange,
    transactionEdits,
    dropTransaction,
  } = connect(base, options);

  function transactionWrite(id: number, path: string, value: Uint8Array) {
    transactionChange({
      writeTransaction: {
        id,
        path,
        value,
      },
    });
  }

  function transactionRemove(id: number, path: string) {
    transactionChange({
      removeTransaction: {
        id,
        path,
      },
    });
  }

  const read = (path: string, revision?: number) =>
    ask("bytes", (request) => ({
      read: {
        request,
        path,
        ...(revision !== undefined && { revision }),
      },
    }));

  const commit: FsAdapter["commit"] = (expected, edits) =>
    ask("revision", (request) => ({
      commit: {
        request,
        expected,
        edits: [...edits],
      },
    }));

  const change = (edit: Edit) => commit(revision(), [edit]);

  const revision = () => query("status", (request) => ({ status: { request } })).revision;

  async function snapshot(at = revision(), include: Selection = () => true): Promise<FsSnapshot> {
    const paths = query("paths", (request) => ({
      paths: {
        request,
        revision: at,
      },
    }));

    const entries = await Promise.all(
      paths
        .filter((path) => include(path))
        .map(async (path): Promise<[string, Uint8Array]> => [path, await read(path, at)]),
    );

    return immutableSnapshot(at, entries);
  }

  return {
    commit,
    snapshot,
    read: (path) => read(path),
    paths: (at) =>
      Promise.try(() =>
        query("paths", (request) => ({
          paths: {
            request,
            ...(at !== undefined && { revision: at }),
          },
        })),
      ),
    write: (path, value) =>
      change({
        path,
        value,
        type: "write",
      }),
    mkdir: (path) =>
      change({
        path,
        type: "mkdir",
      }),
    remove: (path) =>
      change({
        path,
        type: "remove",
      }),
    rename: (path, to) =>
      change({
        path,
        to,
        type: "rename",
      }),
    list: (path) =>
      Promise.try(() =>
        query("entries", (request) => ({
          list: {
            request,
            path,
          },
        })),
      ),
    stat: (path) =>
      Promise.try(
        () =>
          query("info", (request) => ({
            stat: {
              request,
              path,
            },
          })) ?? missing,
      ),
    changes: () => query("changes", (request) => ({ changes: { request } })),
    indexed: (path) =>
      query("indexed", (request) => ({
        indexed: {
          request,
          path,
        },
      })),
    reset: (expected, ignored) =>
      ask("revision", (request) => ({
        reset: {
          request,
          ignored,
          expected: [...expected],
        },
      })),
    async begin(at = revision()) {
      const frozen = await snapshot(at);
      const id = queryTransaction(frozen.revision, frozen.entries());

      return {
        baseRevision: frozen.revision,
        read: (path) => transactionValue(id, path),
        write(path, value) {
          transactionWrite(id, path, value);
        },
        remove(path) {
          transactionRemove(id, path);
        },
        async commit() {
          const item = transactionEdits(id);

          try {
            return await commit(item.revision, item.edits);
          } finally {
            dropTransaction(id);
          }
        },
        close: () => {
          dropTransaction(id);
        },
      };
    },
    status() {
      const freeBytes = options.freeBytes?.();

      return {
        ...query("status", (request) => ({ status: { request } })),
        ...(freeBytes !== undefined && { freeBytes }),
      };
    },
  };
}

export function createFs(initial: Readonly<Record<string, Uint8Array>> = {}): FsAdapter {
  const files = new Map(Object.entries(initial));

  return createOverlay(memoryBase(files));
}
