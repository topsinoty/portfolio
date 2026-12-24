import { noop } from "~/lib/runtime/kernel/io";
import { os } from "@packages/kernel";
import { flatten, resourceCalls, type Port } from "~/lib/runtime/kernel/calls";
import { findTagged } from "~/lib/runtime/package";

type Registered = Readonly<os.Executable & Partial<os.Grants>>;

function executableOf({ name, package: owner, version, kind, memory }: Registered): os.Executable {
  return {
    name,
    package: owner,
    version,
    kind,
    ...(memory !== undefined && { memory }),
  };
}

function grantsOf(grants: Registered): os.Grants {
  return {
    system: grants.system ?? false,
    canSpawn: grants.canSpawn ?? false,
    canManage: grants.canManage ?? false,
    canChdir: grants.canChdir ?? false,
    read: [...(grants.read ?? [])],
    write: [...(grants.write ?? [])],
    ...(grants.uses && { uses: [...grants.uses] }),
  };
}

export function kernelMachine(
  layout: os.LayoutConfig,
  version: string,
  now: number,
  publish: (event: os.SystemEvent) => void,
) {
  const instance = os.Instance.create({
    layout,
    version,
    now,
  });

  function step(message: os.Message) {
    const effects = instance.step(message);

    for (const effect of effects) {
      if (effect.tag === "event") {
        publish(effect.val);
      }
    }

    return effects;
  }

  const port: Port = {
    run(message) {
      step(message);
    },
    call: (message, tag) => findTagged(step(message), tag),
  };

  return {
    ...processCalls(port),
    ...resourceCalls(port),
  };
}

function processCalls({ run, call }: Port) {
  type Launch = Readonly<Omit<os.Start, "grants">>;

  return {
    available: () => {
      run({ tag: "available" });
    },
    layout: () => call({ tag: "layout" }, "layout").val,
    spawn: (registration: Registered, start: Launch, time: number) =>
      call(
        {
          tag: "spawn",
          val: {
            executable: executableOf(registration),
            start: {
              ...start,
              grants: grantsOf(registration),
            },
            now: time,
          },
        },
        "spawned",
      ).val,
    ps: () => call({ tag: "ps" }, "processes").val.map((process) => flatten(process)),
    ready: (pid: number) =>
      call(
        {
          tag: "ready",
          val: pid,
        },
        "ready",
      ).val,
    timedOut: (pid: number) =>
      call(
        {
          tag: "timeout",
          val: pid,
        },
        "timed-out",
      ).val,
    watchPolicy: (source: string, name: string) =>
      call(
        {
          tag: "watch-policy",
          val: {
            source,
            name,
          },
        },
        "watch-policy",
      ).val,
    journal: (line: string) =>
      call(
        {
          tag: "journal",
          val: line,
        },
        "journaled",
      ).val,
    sequence: () => call({ tag: "sequence" }, "sequence").val,
    kill: (caller: number, pid: number) => {
      run({
        tag: "kill",
        val: {
          caller,
          pid,
        },
      });
    },
    stop: (pid: number, reason: os.Reason, code?: number) =>
      call(
        {
          tag: "stop",
          val: {
            pid,
            reason,
            ...(code !== undefined && { code }),
          },
        },
        "stopped",
      ).val,
    wait: (caller: number, pid: number) =>
      call(
        {
          tag: "wait",
          val: {
            caller,
            pid,
          },
        },
        "waited",
      ).val,
    complete: (pid: number) =>
      call(
        {
          tag: "complete",
          val: pid,
        },
        "completed",
      ).val,
    forget: (pid: number) => {
      run({
        tag: "forget",
        val: pid,
      });
    },
    timers: (pid: number, count: number) => {
      run({
        tag: "timers",
        val: {
          pid,
          count,
        },
      });
    },
    measure: (pid: number, bytes: number) => {
      run({
        tag: "measure",
        val: {
          pid,
          bytes,
        },
      });
    },
    cwd: (pid: number) =>
      call(
        {
          tag: "cwd",
          val: pid,
        },
        "cwd",
      ).val,
    locate: (pid: number, path: string) =>
      call(
        {
          tag: "locate",
          val: {
            pid,
            path,
          },
        },
        "located",
      ).val,
    chdir: (pid: number, path: string, info: os.FileInfo | undefined) => {
      run({
        tag: "chdir",
        val: {
          pid,
          path,
          ...(info && { info }),
        },
      });
    },
    register: (name: string) => {
      run({
        tag: "register",
        val: name,
      });
    },
    unregister: (name: string) => {
      run({
        tag: "unregister",
        val: name,
      });
    },
  };
}

export type KernelMachine = ReturnType<typeof kernelMachine>;

export function resolveLayout(config: os.LayoutConfig) {
  return kernelMachine(config, "", 0, noop).layout();
}

export type Revoked = ReturnType<KernelMachine["withdraw"]>;
