import type { MountPorts } from "~/usr/lib/runtime/kernel/types";
import type { KernelMachine } from "~/usr/lib/runtime/kernel/client";
import { missing, type Edit, type FileSystem } from "~/usr/lib/runtime/filesystem";
import { normalize } from "~/usr/lib/runtime/core";
import { liveFiles } from "~/usr/lib/runtime/kernel/virtual";

function absolute(path: string) {
  if (!path.startsWith("/")) {
    throw new Error("INVALID_PATH");
  }

  return normalize(path);
}

function mapEdit(edit: Edit, convert: (path: string) => string): Edit {
  const path = convert(edit.path);

  return edit.type === "rename"
    ? {
        ...edit,
        path,
        to: convert(edit.to),
      }
    : {
        ...edit,
        path,
      };
}

export function createMounts(
  machine: KernelMachine,
  { logs, fs: root, bootLog: boot, virtual, home }: MountPorts,
) {
  const custom = new Map<string, FileSystem>();
  const generated = machine.generated();

  const mounts = () => {
    const status = root.status();

    return machine.mountList(
      home,
      status.backend,
      status.readOnly,
      [...custom].map(([path, adapter]) => ({
        path,
        ...adapter.status(),
      })),
      generated,
    );
  };

  function mount(key: string, adapter: FileSystem) {
    const path = absolute(key);

    machine.mount(path);
    custom.set(path, adapter);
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
      const path = absolute(key);
      const prefix = machine.resolve(pid, path, isWrite);

      if (prefix === "kernel") {
        const generatedFiles = machine.virtualFiles(logs.lines(), boot);

        return {
          adapter: liveFiles(generatedFiles.files, generatedFiles.directories, virtual),
          path,
        };
      }

      return {
        adapter: custom.get(prefix) ?? root,
        path: path.slice(prefix.length) || "/",
      };
    }

    async function commit(revision: number, edits: ReadonlyArray<Edit>): Promise<number> {
      live();
      const [first] = edits;

      if (!first) {
        return root.status().revision;
      }

      const paths: Array<string> = [];

      for (const edit of edits) {
        paths.push(absolute(edit.path));

        if (edit.type === "rename") {
          paths.push(absolute(edit.to));
        }
      }

      const prefix = machine.resolveEdits(pid, paths);
      const adapter = custom.get(prefix) ?? root;

      function convert(path: string) {
        return absolute(path).slice(prefix.length) || "/";
      }

      const normalized = edits.map((edit) => mapEdit(edit, convert));

      return adapter.commit(revision, normalized);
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
        const prefix = `${absolute(path)}/`;

        return info === missing && mounts().some((entry) => entry.path.startsWith(prefix))
          ? {
              type: "directory",
              size: 0,
            }
          : info;
      },
      async list(path) {
        const target = resolve(path, false);
        const entries = await target.adapter.list(target.path);

        live();

        return machine.childMounts(
          absolute(path),
          entries,
          mounts().map((entry) => entry.path),
        );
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
    mounts,
    mount,
    scope,
  };
}
