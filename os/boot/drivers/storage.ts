import type { Manifest } from "~/boot/types";
import type { Base, FsStatus } from "~/lib/runtime/filesystem";
import type { Workspace } from "~/boot/workspace/types";
import type { Storage } from "~/lib/runtime/storage";
import { link } from "~/lib/runtime/core/port";

export type VolumeParts = Readonly<{
  base: Base;
  workspace: Workspace;
  manifest: Manifest;
}>;

export function browserVolume({ base, workspace, manifest }: VolumeParts) {
  const { persist, freeBytes } = workspace.options;

  function status(): FsStatus {
    const { backend = "memory", revision = 0, readOnly = false, reason } = workspace.options;
    const free = freeBytes?.();

    return {
      backend,
      revision,
      readOnly,
      ...(reason !== undefined && { reason }),
      ...(free !== undefined && { freeBytes: free }),
    };
  }

  const storage: Storage = {
    mount: () => ({
      manifest,
      status: status(),
      index: base.index,
      changes: workspace.options.changes ?? [],
    }),
    read: (path) => base.read(path),
    async save(expected, revision, changes) {
      if (!persist) {
        throw new Error("READ_ONLY");
      }

      await persist(expected, revision, changes);

      return freeBytes?.();
    },
  };

  return {
    storage,
    status,
  };
}

export function pageDriver(storage: Storage) {
  return (name: string) => {
    if (name !== "storage") {
      throw new Error(`UNKNOWN_DRIVER: ${name}`);
    }

    const { port1, port2 } = new MessageChannel();

    link(port1).expose(storage);

    return port2;
  };
}
