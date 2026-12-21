import type { KernelPorts, Mount, SystemState } from "~/usr/lib/runtime/kernel/types";
import { compareNames, type DirectoryEntry, type FileSystem } from "~/usr/lib/runtime/filesystem";
import { canonicalBytes, encode } from "@packages/core";

export function liveFiles(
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

export function childMounts(path: string, entries: Array<DirectoryEntry>, mounts: Array<Mount>) {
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

export function mountList(
  root: FileSystem,
  custom: ReadonlyMap<string, FileSystem>,
  home: string,
  generated: ReadonlyArray<string>,
): Array<Mount> {
  const status = root.status();

  const entries: Array<Mount> = [
    {
      path: "/",
      source: `release + ${status.backend}`,
      writable: !status.readOnly,
      exportable: true,
    },
  ];

  for (const path of [home, "/usr/src"]) {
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
