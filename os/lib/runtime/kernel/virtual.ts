import type { KernelPorts } from "~/lib/runtime/kernel/types";
import type { FileSystem } from "~/lib/runtime/filesystem";
import type { VirtualFile } from "@packages/kernel";

export function liveFiles(
  records: ReadonlyArray<VirtualFile>,
  directories: ReadonlyArray<string>,
  virtual: KernelPorts["virtual"],
): FileSystem {
  const files = new Map(records.map(({ path, bytes }) => [path, new Uint8Array(bytes)]));

  return virtual(files, directories);
}
