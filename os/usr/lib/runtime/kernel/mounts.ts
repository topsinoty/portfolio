import type { MountPorts } from "~/usr/lib/runtime/kernel/types";
import type { KernelMachine } from "~/usr/lib/runtime/kernel/client";
import { missing, type Edit, type FileSystem } from "~/usr/lib/runtime/filesystem";
import { liveFiles } from "~/usr/lib/runtime/kernel/virtual";

export function createMounts(
  machine: KernelMachine,
  { logs, fs: root, bootLog: boot, virtual }: MountPorts,
) {
  const custom = new Map<string, FileSystem>();

  const snapshot = () => {
    const status = root.status();

    return machine.snapshot(
      status.backend,
      status.readOnly,
      [...custom].map(([path, adapter]) => ({
        path,
        ...adapter.status(),
      })),
    );
  };

  function mount(key: string, adapter: FileSystem) {
    custom.set(machine.mount(key), adapter);
  }

  function scope(pid: number, signal: AbortSignal): FileSystem {
    function live() {
      if (signal.aborted) {
        throw new Error("CANCELLED");
      }
    }

    function isVisible(path: string) {
      return machine.visible(pid, path);
    }

    function resolve(key: string, isWrite: boolean) {
      live();
      const { prefix, path, generated } = machine.resolve(pid, key, isWrite);

      if (generated) {
        const generatedFiles = machine.virtualFiles(logs.lines(), boot);

        return {
          adapter: liveFiles(generatedFiles.files, generatedFiles.directories, virtual),
          path,
        };
      }

      return {
        adapter: custom.get(prefix) ?? root,
        path,
      };
    }

    async function commit(revision: number, edits: ReadonlyArray<Edit>): Promise<number> {
      live();
      const resolved = machine.resolveEdits(pid, edits);

      return (custom.get(resolved.prefix) ?? root).commit(revision, resolved.edits);
    }

    async function single(edit: Edit) {
      const { adapter } = resolve(edit.path, true);

      return commit(adapter.status().revision, [edit]);
    }

    return {
      commit,
      status() {
        live();

        return root.status();
      },
      async read(path) {
        const target = resolve(path, false);
        const value = await target.adapter.read(target.path);

        live();

        return value;
      },
      async stat(path) {
        const target = resolve(path, false);
        const info = await target.adapter.stat(target.path);

        return machine.stat(path, info ?? undefined) ?? missing;
      },
      async list(path) {
        const target = resolve(path, false);
        const entries = await target.adapter.list(target.path);

        live();

        return machine.list(path, entries);
      },
      write: (path, value) =>
        single({
          path,
          value,
          type: "write",
        }),
      mkdir: (path) =>
        single({
          path,
          type: "mkdir",
        }),
      remove: (path) =>
        single({
          path,
          type: "remove",
        }),
      rename: (path, to) =>
        single({
          path,
          to,
          type: "rename",
        }),
      async paths(revision) {
        live();
        const keys = await root.paths(revision);

        live();

        return keys.filter((path) => isVisible(path));
      },
      async snapshot(revision, shouldInclude = () => true) {
        live();

        const files = await root.snapshot(
          revision,
          (path) => isVisible(path) && shouldInclude(path),
        );

        live();

        return files;
      },
    };
  }

  return {
    snapshot,
    mount,
    scope,
  };
}
