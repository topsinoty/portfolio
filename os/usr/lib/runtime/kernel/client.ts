import {
  create,
  type Exit,
  type EventKind,
  type Details,
  type Executable,
  type InterfaceState,
  type HostKind,
  type HostPolicy,
  type Process as PackageProcess,
  type Provider,
  type Start,
  type SystemEvent,
} from "@packages/kernel";
import {
  cwd,
  generated,
  interfaces,
  isReady,
  isTimedOut,
  isRetained,
  isValid,
  isVisible,
  processes,
  receive,
  reserved,
  resolved,
  revoked,
  spawned,
  stopped,
  waited,
} from "~/usr/lib/runtime/kernel/effects";

export type { Revoked } from "~/usr/lib/runtime/kernel/effects";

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
    hostPolicy(source: string, kind: HostKind, name: string): HostPolicy {
      const effect = receive(instance, {
        hostPolicy: {
          source,
          kind,
          name,
        },
      });

      if (typeof effect !== "string" && "hostPolicy" in effect) {
        return effect.hostPolicy.policy;
      }

      throw new Error("INVALID_EFFECT");
    },
    event(kind: EventKind, pid: number, result?: Exit): SystemEvent {
      const effect = receive(instance, {
        event: {
          kind,
          pid,
          ...(result && { result }),
        },
      });

      if (typeof effect !== "string" && "event" in effect) {
        return effect.event.event;
      }

      throw new Error("INVALID_EFFECT");
    },
    sequence() {
      const effect = receive(instance, "sequence");

      if (typeof effect !== "string" && "sequence" in effect) {
        return effect.sequence.value;
      }

      throw new Error("INVALID_EFFECT");
    },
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
    reserve(pid: number, name: string, isFocused: boolean, hasActivation: boolean) {
      return reserved(
        receive(instance, {
          reserve: {
            pid,
            name,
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
  };
}

export type KernelMachine = ReturnType<typeof kernelMachine>;
