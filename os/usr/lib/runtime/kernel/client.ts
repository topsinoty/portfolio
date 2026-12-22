import {
  create,
  type Effect,
  type EventKind,
  type Exit,
  type DirectoryEntry,
  type Executable,
  type HostKind,
  type CustomMount,
  type Message,
  type Provider,
  type Start,
} from "@packages/kernel";
import { ask, type Tag } from "~/usr/lib/runtime/package";

export function kernelMachine(home: string, version: string, now: number) {
  const instance = create({
    home,
    version,
    now,
  });

  const port = {
    run(message: Message) {
      instance.step(message);
    },
    call: <K extends Tag<Effect>>(message: Message, tag: K) => ask(instance, message, tag),
  };

  return {
    ...processCalls(port),
    ...resourceCalls(port),
  };
}

type Port = Readonly<{
  run(message: Message): void;
  call<K extends Tag<Effect>>(message: Message, tag: K): ReturnType<typeof ask<Message, Effect, K>>;
}>;

function processCalls({ run, call }: Port) {
  return {
    available: () => {
      run("available");
    },
    spawn: (executable: Executable, start: Start, time: number) =>
      call(
        {
          spawn: {
            executable,
            start,
            now: time,
          },
        },
        "spawned",
      ).details,
    ps: () =>
      call("ps", "processes").items.map(({ info, handles }) => ({
        ...info,
        handles,
      })),
    ready: (pid: number) => call({ ready: { pid } }, "ready").changed,
    timedOut: (pid: number) => call({ timeout: { pid } }, "timedOut").timedOut,
    hostPolicy: (source: string, kind: HostKind, name: string) =>
      call(
        {
          hostPolicy: {
            source,
            kind,
            name,
          },
        },
        "hostPolicy",
      ).policy,
    event: (kind: EventKind, pid: number, result?: Exit) =>
      call(
        {
          event: {
            kind,
            pid,
            ...(result && { result }),
          },
        },
        "event",
      ).event,
    sequence: () => call("sequence", "sequence").value,
    kill: (caller: number, pid: number) => {
      run({
        kill: {
          caller,
          pid,
        },
      });
    },
    stop: (outcome: Exit) => call({ stop: { outcome } }, "stopped").children,
    wait: (caller: number, pid: number) =>
      call(
        {
          wait: {
            caller,
            pid,
          },
        },
        "waited",
      ).outcome,
    complete: (pid: number) => call({ complete: { pid } }, "completed").retain,
    forget: (pid: number) => {
      run({ forget: { pid } });
    },
    timers: (pid: number, count: number) => {
      run({
        timers: {
          pid,
          count,
        },
      });
    },
    window: (pid: number, id?: string) => {
      run({
        window: {
          pid,
          id,
        },
      });
    },
    measure: (pid: number, bytes: number) => {
      run({
        measure: {
          pid,
          bytes,
        },
      });
    },
    cwd: (pid: number) => call({ cwd: { pid } }, "cwd").path,
    chdir: (pid: number, path: string) => {
      run({
        chdir: {
          pid,
          path,
        },
      });
    },
  };
}

function resourceCalls({ run, call }: Port) {
  return {
    generated: () => call("generated", "generated").paths,
    mount: (path: string) => {
      run({ mount: { path } });
    },
    visible: (pid: number, path: string) =>
      call(
        {
          visible: {
            pid,
            path,
          },
        },
        "visible",
      ).visible,
    resolve: (pid: number, path: string, isWrite: boolean) =>
      call(
        {
          resolve: {
            pid,
            path,
            write: isWrite,
          },
        },
        "resolved",
      ).prefix,
    provide: (provider: Provider, owner: number) => {
      run({
        provide: {
          provider,
          owner,
        },
      });
    },
    withdraw: (name: string) => call({ withdraw: { name } }, "revoked"),
    release: (pid: number) => call({ release: { pid } }, "revoked"),
    reserve: (
      pid: number,
      name: string,
      reason: string,
      isFocused: boolean,
      hasActivation: boolean,
    ) =>
      call(
        {
          reserve: {
            pid,
            name,
            reason,
            focused: isFocused,
            activated: hasActivation,
          },
        },
        "reserved",
      ),
    deny: (id: number) => {
      run({ deny: { id } });
    },
    confirm: (id: number, isAllowed: boolean, isFocused: boolean) => {
      run({
        confirm: {
          id,
          allowed: isAllowed,
          focused: isFocused,
        },
      });
    },
    activate: (id: number) => {
      run({ activate: { id } });
    },
    valid: (id: number) => call({ valid: { id } }, "valid").valid,
    close: (id: number) => {
      run({ close: { id } });
    },
    interfaces: () => call("interfaces", "interfaces").records,
    childMounts: (path: string, entries: Array<DirectoryEntry>, mounts: Array<string>) =>
      call(
        {
          childMounts: {
            path,
            entries,
            mounts,
          },
        },
        "childMounts",
      ).entries,
    virtualFiles: (logs: ReadonlyArray<string>, boot: ReadonlyArray<string>) =>
      call(
        {
          virtualFiles: {
            logs: [...logs],
            boot: [...boot],
          },
        },
        "virtualFiles",
      ),
    mountList: (
      homePath: string,
      rootBackend: string,
      isRootReadOnly: boolean,
      custom: ReadonlyArray<CustomMount>,
      generated: ReadonlyArray<string>,
    ) =>
      call(
        {
          mountList: {
            rootBackend,
            home: homePath,
            rootReadOnly: isRootReadOnly,
            custom: [...custom],
            generated: [...generated],
          },
        },
        "mountList",
      ).mounts,
    resolveEdits: (pid: number, paths: ReadonlyArray<string>) =>
      call(
        {
          resolveEdits: {
            pid,
            paths: [...paths],
          },
        },
        "resolvedEdits",
      ).prefix,
  };
}

export type KernelMachine = ReturnType<typeof kernelMachine>;
export type Revoked = ReturnType<KernelMachine["withdraw"]>;
