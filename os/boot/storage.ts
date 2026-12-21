import type { Manifest } from "~/boot/types";
import type { Base, FsStatus } from "~/usr/lib/runtime/filesystem";
import type { Workspace } from "~/boot/workspace/types";
import type { BuildOptions } from "@packages/site-build";
import type { Storage } from "~/usr/lib/runtime/storage";

export type VolumeParts = Readonly<{
  base: Base;
  workspace: Workspace;
  manifest: Manifest;
  options: BuildOptions;
}>;

export function browserVolume({ base, workspace, manifest, options }: VolumeParts) {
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
      options,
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
    staged: () => Promise.reject(new Error("No staged release")),
  };

  return {
    storage,
    status,
  };
}
