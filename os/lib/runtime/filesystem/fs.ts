import { connect } from "~/lib/runtime/filesystem/driver";
import { memoryBase } from "~/lib/runtime/filesystem/base";
import { immutableSnapshot } from "~/lib/runtime/filesystem/snapshot";
import { missing } from "~/lib/runtime/filesystem/missing";
import { changed, changeOf, edited } from "~/lib/runtime/filesystem/edits";
import type {
  Base,
  Edit,
  FsAdapter,
  FsSnapshot,
  OverlayOptions,
  Selection,
} from "~/lib/runtime/filesystem/types";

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
      tag: "write-transaction",
      val: {
        id,
        path,
        value,
      },
    });
  }

  function transactionRemove(id: number, path: string) {
    transactionChange({
      tag: "remove-transaction",
      val: {
        id,
        path,
      },
    });
  }

  const read = async (path: string, revision?: number) => {
    const answer = await ask("bytes", (request) => ({
      tag: "read",
      val: {
        request,
        path,
        ...(revision !== undefined && { revision }),
      },
    }));

    return answer.val;
  };

  const commit: FsAdapter["commit"] = async (expected, edits) => {
    const answer = await ask("revision", (request) => ({
      tag: "commit",
      val: {
        request,
        expected,
        edits: edits.map((edit) => edited(edit)),
      },
    }));

    return answer.val;
  };

  const change = (edit: Edit) => commit(revision(), [edit]);

  const revision = () =>
    query("status", (request) => ({
      tag: "status",
      val: request,
    })).val.revision;

  async function snapshot(at = revision(), include: Selection = () => true): Promise<FsSnapshot> {
    const { val: paths } = query("paths", (request) => ({
      tag: "paths",
      val: {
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
      Promise.try(
        () =>
          query("paths", (request) => ({
            tag: "paths",
            val: {
              request,
              ...(at !== undefined && { revision: at }),
            },
          })).val,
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
      Promise.try(
        () =>
          query("entries", (request) => ({
            tag: "list",
            val: {
              request,
              path,
            },
          })).val,
      ),
    stat: (path) =>
      Promise.try(
        () =>
          query("info", (request) => ({
            tag: "stat",
            val: {
              request,
              path,
            },
          })).val ?? missing,
      ),
    changes: () =>
      query("changes", (request) => ({
        tag: "changes",
        val: request,
      })).val.map((item) => changeOf(item)),
    indexed: (path) =>
      query("indexed", (request) => ({
        tag: "indexed",
        val: {
          request,
          path,
        },
      })).val,
    reset: async (expected, ignored) => {
      const answer = await ask("revision", (request) => ({
        tag: "reset",
        val: {
          request,
          ignored,
          expected: expected.map((item) => changed(item)),
        },
      }));

      return answer.val;
    },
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
        ...query("status", (request) => ({
          tag: "status",
          val: request,
        })).val,
        ...(freeBytes !== undefined && { freeBytes }),
      };
    },
  };
}

export function createFs(initial: Readonly<Record<string, Uint8Array>> = {}): FsAdapter {
  const files = new Map(Object.entries(initial));

  return createOverlay(memoryBase(files));
}
