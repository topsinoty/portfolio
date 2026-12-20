import {
  compareNames,
  missing,
  type DirectoryEntry,
  type Edit,
  type FileSystem,
} from "../../fs/src/index.ts";
import { canonicalBytes, encode, isWithin, normalize } from "../../foundation/src/index.ts";
import type { KernelPorts, Mount, Registration, SystemState } from "./types.ts";

type MountPorts = Pick<KernelPorts, "fs" | "logs"> & Pick<KernelPorts, "bootLog" | "virtual">;

const generated = ["/proc", "/sys", "/dev", "/var/log"];
const privatePaths = ["/home/visitor", "/usr/src"];

function liveFiles(
  state: SystemState,
  logs: ReadonlyArray<string>,
  boot: ReadonlyArray<string>,
  virtual: KernelPorts["virtual"],
): FileSystem {
  const files = new Map<string, Uint8Array>();

  for (const process of state.processes) {
    const prefix = `/proc/${String(process.pid)}/`;

    files.set(`${prefix}cmdline`, encode([process.name, ...process.args].join(" ")));
    files.set(`${prefix}status`, canonicalBytes(process));

    files.set(
      `${prefix}caps`,
      canonicalBytes({
        handles: process.handles,
        timers: process.timers,
        ...(process.window && { window: process.window }),
      }),
    );
  }

  for (const item of state.interfaces) {
    files.set(`/sys/interfaces/${item.name}`, canonicalBytes(item));
  }

  for (const device of state.devices) {
    files.set(`/dev/${device.name}`, canonicalBytes(device));
  }

  files.set("/dev/null", new Uint8Array());
  files.set("/var/log/system.log", encode(logs.join("\n")));

  if (boot.length > 0) {
    files.set("/var/log/boot.log", encode(boot.join("\n")));
  }

  return virtual(files, ["/sys/interfaces", "/proc"]);
}

function isGenerated(path: string) {
  return generated.some((root) => isWithin(path, root));
}

function absolute(path: string) {
  if (!path.startsWith("/")) {
    throw new Error("INVALID_PATH");
  }

  return normalize(path);
}

function allowed(path: string, roots: ReadonlyArray<string>) {
  if (roots.every((root) => !isWithin(path, root))) {
    throw new Error("PERMISSION_DENIED");
  }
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

function childMounts(path: string, entries: Array<DirectoryEntry>, mounts: Array<Mount>) {
  const names = new Map(entries.map((entry) => [entry.name, entry]));

  const prefix = path === "/" ? "/" : `${path}/`;

  const children = mounts
    .filter((mount) => mount.path !== path && mount.path.startsWith(prefix))
    .map((mount) => mount.path.slice(prefix.length).split("/", 1)[0] ?? "");

  for (const name of children) {
    names.set(name, {
      name,
      type: "directory",
      size: 0,
    });
  }

  return names.values().toArray().toSorted(compareNames);
}

function mountPoint(key: string, custom: ReadonlyMap<string, FileSystem>) {
  const path = absolute(key);

  if (
    path === "/" ||
    isGenerated(path) ||
    custom.has(path) ||
    generated.some((item) => isWithin(item, path))
  ) {
    throw new Error("CONFLICT");
  }

  return path;
}

function mountList(root: FileSystem, custom: ReadonlyMap<string, FileSystem>): Array<Mount> {
  const status = root.status();

  const entries: Array<Mount> = [
    {
      path: "/",
      source: `release + ${status.backend}`,
      writable: !status.readOnly,
      exportable: true,
    },
  ];

  for (const path of privatePaths) {
    entries.push({
      path,
      source: status.backend,
      writable: !status.readOnly,
      exportable: false,
    });
  }

  for (const path of generated) {
    entries.push({
      path,
      source: path === "/var/log" ? "tab" : "kernel",
      writable: false,
      exportable: false,
    });
  }

  for (const [path, adapter] of custom) {
    const { backend, readOnly } = adapter.status();

    entries.push({
      path,
      source: backend,
      writable: !readOnly,
      exportable: false,
    });
  }

  return entries;
}

export function createMounts(
  snapshot: () => SystemState,
  { logs, fs: root, bootLog: boot, virtual }: MountPorts,
) {
  type Target = Readonly<{
    adapter: FileSystem;
    path: string;
  }>;
  const custom = new Map<string, FileSystem>();

  const mounts = () => mountList(root, custom);

  function mount(key: string, adapter: FileSystem) {
    custom.set(mountPoint(key, custom), adapter);
  }

  function resolve(path: string): Target {
    if (isGenerated(path)) {
      return {
        path,
        adapter: liveFiles(snapshot(), logs.lines(), boot, virtual),
      };
    }

    let prefix = "";
    let adapter = root;

    for (const [key, value] of custom) {
      if (isWithin(path, key) && key.length > prefix.length) {
        [prefix, adapter] = [key, value];
      }
    }

    return {
      adapter,
      path: path.slice(prefix.length) || "/",
    };
  }

  function scope(program: Registration, signal: AbortSignal): FileSystem {
    const read = program.read ?? [];
    const write = program.write ?? [];

    function live() {
      if (signal.aborted) {
        throw new Error("CANCELLED");
      }
    }

    function isVisible(path: string) {
      return (
        !isGenerated(path) &&
        resolve(path).adapter === root &&
        read.some((key) => isWithin(path, key))
      );
    }

    function get(path: string) {
      live();
      const key = absolute(path);

      allowed(key, read);

      return resolve(key);
    }

    function writable(key: string) {
      live();
      const path = absolute(key);

      allowed(path, write);

      if (isGenerated(path) || mounts().some((item) => isWithin(item.path, path))) {
        throw new Error("READ_ONLY");
      }

      return resolve(path);
    }

    async function commit(revision: number, edits: ReadonlyArray<Edit>): Promise<number> {
      live();
      const [first] = edits;

      if (!first) {
        return root.status().revision;
      }

      const { adapter } = writable(first.path);

      function convert(path: string) {
        const target = writable(path);

        if (target.adapter !== adapter) {
          throw new Error("CONFLICT");
        }

        return target.path;
      }

      const normalized = edits.map((edit) => mapEdit(edit, convert));

      return adapter.commit(revision, normalized);
    }

    async function single(edit: Edit) {
      const { adapter } = writable(edit.path);

      return commit(adapter.status().revision, [edit]);
    }

    return {
      commit,
      status() {
        live();

        return root.status();
      },
      async read(path) {
        const target = get(path);
        const value = await target.adapter.read(target.path);

        live();

        return value;
      },
      async stat(path) {
        const target = get(path);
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
        const target = get(path);
        const entries = await target.adapter.list(target.path);

        live();

        return childMounts(absolute(path), entries, mounts());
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
