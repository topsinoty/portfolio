import type { KernelPorts, Mount } from "~/usr/lib/runtime/kernel/types";
import type { FileSystem } from "~/usr/lib/runtime/filesystem";
import type { VirtualFile } from "@packages/kernel";

export function liveFiles(
  records: ReadonlyArray<VirtualFile>,
  directories: ReadonlyArray<string>,
  virtual: KernelPorts["virtual"],
): FileSystem {
  const files = new Map(records.map(({ path, bytes }) => [path, new Uint8Array(bytes)]));

  return virtual(files, directories);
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
