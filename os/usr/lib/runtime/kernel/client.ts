import {
  create,
  type Effect,
  type EventKind,
  type Exit,
  type Executable,
  type FileInfo,
  type HostKind,
  type Message,
  type Reason,
  type Start,
} from "@packages/kernel";
import { resourceCalls, type Port } from "~/usr/lib/runtime/kernel/calls";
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
    ps: () => call("ps", "processes").items,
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
    stop: (pid: number, reason: Reason, code?: number) =>
      call(
        {
          stop: {
            pid,
            reason,
            ...(code !== undefined && { code }),
          },
        },
        "stopped",
      ),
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
    locate: (pid: number, path: string) =>
      call(
        {
          locate: {
            pid,
            path,
          },
        },
        "located",
      ).path,
    chdir: (pid: number, path: string, info: FileInfo | undefined) => {
      run({
        chdir: {
          pid,
          path,
          info,
        },
      });
    },
    register: (name: string) => {
      run({ register: { name } });
    },
    unregister: (name: string) => {
      run({ unregister: { name } });
    },
  };
}

export type KernelMachine = ReturnType<typeof kernelMachine>;
export type Revoked = ReturnType<KernelMachine["withdraw"]>;
