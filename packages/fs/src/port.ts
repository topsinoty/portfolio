import type { Link } from "../../foundation/src/index.ts";
import { immutableSnapshot } from "./fs.ts";
import type { FileSystem, FsStatus } from "./types.ts";

export function fileMethods(fs: FileSystem) {
  return {
    read: fs.read.bind(fs),
    stat: fs.stat.bind(fs),
    list: fs.list.bind(fs),
    paths: fs.paths.bind(fs),
    commit: fs.commit.bind(fs),
    write: fs.write.bind(fs),
    remove: fs.remove.bind(fs),
    mkdir: fs.mkdir.bind(fs),
    rename: fs.rename.bind(fs),
    status: fs.status.bind(fs),
    async entries(at: number, names: ReadonlySet<string>) {
      const frozen = await fs.snapshot(at, (key) => names.has(key));

      return frozen.entries();
    },
  };
}

export type FileMethods = ReturnType<typeof fileMethods>;

export type RemoteFiles = Readonly<{
  fs: FileSystem;
  update(status: FsStatus): void;
}>;

export function remoteFiles(connection: () => Link<FileMethods>, initial: FsStatus): RemoteFiles {
  let latest = initial;

  function update(status: FsStatus) {
    if (status.revision >= latest.revision) {
      latest = status;
    }
  }

  async function changed(result: Promise<number>) {
    try {
      return await result;
    } finally {
      update(await connection().call("status"));
    }
  }

  const fs: FileSystem = {
    read: (path) => connection().call("read", path),
    stat: (path) => connection().call("stat", path),
    list: (path) => connection().call("list", path),
    paths: (at) => connection().call("paths", at),
    commit: (at, edits) => changed(connection().call("commit", at, edits)),
    write: (path, value) => changed(connection().call("write", path, value)),
    remove: (path) => changed(connection().call("remove", path)),
    mkdir: (path) => changed(connection().call("mkdir", path)),
    rename: (from, to) => changed(connection().call("rename", from, to)),
    status: () => latest,
    async snapshot(at = latest.revision, include = () => true) {
      const keys = await fs.paths(at);

      const entries = await connection().call(
        "entries",
        at,
        new Set(keys.filter((path) => include(path))),
      );

      return immutableSnapshot(at, entries);
    },
  };

  return {
    fs,
    update,
  };
}
