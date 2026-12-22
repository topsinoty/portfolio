import type {
  create,
  CustomMount,
  DirectoryEntry,
  Executable,
  Start,
} from "@packages/kernel";
import {
  children,
  interfaces,
  mountRecords,
  receive,
  spawned,
  virtualFiles,
  resolvedEdits,
} from "~/usr/lib/runtime/kernel/effects";

export function collectVirtualFiles(
  instance: ReturnType<typeof create>,
  logs: ReadonlyArray<string>,
  boot: ReadonlyArray<string>,
) {
  return virtualFiles(
    receive(instance, {
      virtualFiles: {
        logs: [...logs],
        boot: [...boot],
      },
    }),
  );
}

export function collectMounts(
  instance: ReturnType<typeof create>,
  homePath: string,
  rootBackend: string,
  isRootReadOnly: boolean,
  customMounts: ReadonlyArray<CustomMount>,
  generatedPaths: ReadonlyArray<string>,
) {
  return mountRecords(
    receive(instance, {
      mountList: {
        rootBackend,
        rootReadOnly: isRootReadOnly,
        custom: [...customMounts],
        generated: [...generatedPaths],
        home: homePath,
      },
    }),
  );
}

export function collectInterfaces(instance: ReturnType<typeof create>) {
  return interfaces(receive(instance, "interfaces"));
}

export function spawnProcess(
  instance: ReturnType<typeof create>,
  executable: Executable,
  start: Start,
  time: number,
) {
  return spawned(
    receive(instance, {
      spawn: {
        executable,
        start,
        now: time,
      },
    }),
  );
}

export function collectChildren(
  instance: ReturnType<typeof create>,
  path: string,
  entries: ReadonlyArray<DirectoryEntry>,
  mounts: ReadonlyArray<string>,
) {
  return children(
    receive(instance, {
      childMounts: {
        path,
        entries: [...entries],
        mounts: [...mounts],
      },
    }),
  );
}

export function collectResolvedEdits(
  instance: ReturnType<typeof create>,
  pid: number,
  paths: ReadonlyArray<string>,
) {
  return resolvedEdits(
    receive(instance, {
      resolveEdits: {
        pid,
        paths: [...paths],
      },
    }),
  );
}
