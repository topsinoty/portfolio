import {
  create,
  type Exit,
  type Details,
  type DirectoryEntry,
  type Executable,
  type InterfaceState,
  type CustomMount,
  type MountRecord,
  type Process as PackageProcess,
  type Provider,
  type Start,
} from "@packages/kernel";
import {
  cwd,
  children,
  generated,
  interfaces,
  isReady,
  isTimedOut,
  isRetained,
  isValid,
  isVisible,
  hostPolicy,
  event,
  processes,
  receive,
  reserved,
  resolved,
  revoked,
  spawned,
  stopped,
  sequence,
  waited,
  virtualFiles,
  mountRecords,
} from "~/usr/lib/runtime/kernel/effects";

export type { Revoked } from "~/usr/lib/runtime/kernel/effects";

function collectVirtualFiles(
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

function collectMounts(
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
        home: homePath,
        rootBackend,
        rootReadOnly: isRootReadOnly,
        custom: [...customMounts],
        generated: [...generatedPaths],
      },
    }),
  );
}

export function kernelMachine(home: string, version: string, now: number) {
  const instance = create({
    home,
    version,
    now,
  });

  return {
    available() {
      receive(instance, "available");
    },
    spawn(executable: Executable, start: Start, time: number) {
      return spawned(
        receive(instance, {
          spawn: {
            executable,
            start,
            now: time,
          },
        }),
      );
    },
    ps(): Array<Details & Pick<PackageProcess, "handles">> {
      return processes(receive(instance, "ps")).map(({ info, handles }) => ({
        ...info,
        handles,
      }));
    },
    ready(pid: number) {
      return isReady(receive(instance, { ready: { pid } }));
    },
    timedOut(pid: number) {
      return isTimedOut(receive(instance, { timeout: { pid } }));
    },
    hostPolicy: (source: string, kind: Parameters<typeof hostPolicy>[2], name: string) =>
      hostPolicy(instance, source, kind, name),
    event: (kind: Parameters<typeof event>[1], pid: number, result?: Exit) =>
      event(instance, kind, pid, result),
    sequence: () => sequence(instance),
    kill(caller: number, pid: number) {
      receive(instance, {
        kill: {
          caller,
          pid,
        },
      });
    },
    stop(outcome: Exit) {
      return stopped(receive(instance, { stop: { outcome } }));
    },
    wait(caller: number, pid: number) {
      return waited(
        receive(instance, {
          wait: {
            caller,
            pid,
          },
        }),
      );
    },
    complete(pid: number) {
      return isRetained(receive(instance, { complete: { pid } }));
    },
    forget(pid: number) {
      receive(instance, { forget: { pid } });
    },
    timers(pid: number, count: number) {
      receive(instance, {
        timers: {
          pid,
          count,
        },
      });
    },
    window(pid: number, id?: string) {
      receive(instance, {
        window: {
          pid,
          id,
        },
      });
    },
    measure(pid: number, bytes: number) {
      receive(instance, {
        measure: {
          pid,
          bytes,
        },
      });
    },
    cwd(pid: number) {
      return cwd(receive(instance, { cwd: { pid } }));
    },
    chdir(pid: number, path: string) {
      receive(instance, {
        chdir: {
          pid,
          path,
        },
      });
    },
    generated() {
      return generated(receive(instance, "generated"));
    },
    mount(path: string) {
      receive(instance, { mount: { path } });
    },
    visible(pid: number, path: string) {
      return isVisible(
        receive(instance, {
          visible: {
            pid,
            path,
          },
        }),
      );
    },
    resolve(pid: number, path: string, isWrite: boolean) {
      return resolved(
        receive(instance, {
          resolve: {
            pid,
            path,
            write: isWrite,
          },
        }),
      );
    },
    provide(provider: Provider, owner: number) {
      receive(instance, {
        provide: {
          provider,
          owner,
        },
      });
    },
    withdraw(name: string) {
      return revoked(receive(instance, { withdraw: { name } }));
    },
    release(pid: number) {
      return revoked(receive(instance, { release: { pid } }));
    },
    reserve(pid: number, name: string, reason: string, isFocused: boolean, hasActivation: boolean) {
      return reserved(
        receive(instance, {
          reserve: {
            pid,
            name,
            reason,
            focused: isFocused,
            activated: hasActivation,
          },
        }),
      );
    },
    deny(id: number) {
      receive(instance, { deny: { id } });
    },
    confirm(id: number, isAllowed: boolean, isFocused: boolean) {
      receive(instance, {
        confirm: {
          id,
          allowed: isAllowed,
          focused: isFocused,
        },
      });
    },
    activate(id: number) {
      receive(instance, { activate: { id } });
    },
    valid(id: number) {
      return isValid(receive(instance, { valid: { id } }));
    },
    close(id: number) {
      receive(instance, { close: { id } });
    },
    interfaces(): Array<InterfaceState> {
      return interfaces(receive(instance, "interfaces"));
    },
    childMounts(path: string, entries: Array<DirectoryEntry>, mounts: Array<string>) {
      return children(
        receive(instance, {
          childMounts: {
            path,
            entries,
            mounts,
          },
        }),
      );
    },
    virtualFiles(logs: ReadonlyArray<string>, boot: ReadonlyArray<string>) {
      return collectVirtualFiles(instance, logs, boot);
    },
    mountList(
      homePath: string,
      rootBackend: string,
      isRootReadOnly: boolean,
      customMounts: ReadonlyArray<CustomMount>,
      generatedPaths: ReadonlyArray<string>,
    ): Array<MountRecord> {
      return collectMounts(
        instance,
        homePath,
        rootBackend,
        isRootReadOnly,
        customMounts,
        generatedPaths,
      );
    },
  };
}

export type KernelMachine = ReturnType<typeof kernelMachine>;
