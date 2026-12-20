import { createLogBuffer, type Logger } from "../../foundation/src/index.ts";
import { createMounts } from "./mounts.ts";
import { createProcess, type Runtime } from "./process.ts";
import { createResources } from "./resources.ts";
import type {
  ExitResult,
  Kernel,
  KernelOptions,
  Process,
  Registration,
  SpawnOptions,
  Sys,
  SystemEvent,
  SystemState,
  Ticket,
} from "./types.ts";

function createEvents(logger: Logger) {
  let sequence = 0;
  const listeners = new Set<(event: SystemEvent) => void>();
  const pending: Array<SystemEvent> = [];
  let isDispatching = false;

  function notify(kind: SystemEvent["kind"], pid: number, result?: ExitResult) {
    sequence += 1;

    pending.push(
      Object.freeze({
        kind,
        pid,
        sequence,
        ...(result && { result }),
      }),
    );

    if (isDispatching) {
      return;
    }

    isDispatching = true;

    for (const event of pending) {
      for (const listener of listeners) {
        try {
          listener(event);
        } catch {
          logger.warn("A state listener failed.");
        }
      }
    }

    pending.length = 0;
    isDispatching = false;
  }

  return {
    notify,
    sequence: () => sequence,
    subscribe(listener: (event: SystemEvent) => void) {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };
}

interface Completed {
  readonly outcome: ExitResult;
  readonly timer: ReturnType<typeof setTimeout>;
}

interface ProcessHost {
  get(pid: number): Runtime;
  spawn(
    name: string,
    parameters: ReadonlyArray<string>,
    input: SpawnOptions,
    caller: number,
  ): Ticket;
  wait(pid: number): Promise<ExitResult>;
  kill(pid: number): Promise<ExitResult>;
}

function controls(pid: number, host: ProcessHost): Omit<Sys, "chdir"> {
  function parent() {
    const task = host.get(pid);

    task.owner.signal.throwIfAborted();

    return task;
  }

  return {
    spawn(name, parameters, input = {}) {
      const task = parent();

      if (!(task.owner.program.system && task.owner.program.canSpawn)) {
        throw new Error("PERMISSION_DENIED");
      }

      const ticket = host.spawn(name, parameters, input, pid);

      task.children.add(ticket.pid);

      return ticket;
    },
    async wait(id) {
      if (!parent().children.delete(id)) {
        throw new Error("PERMISSION_DENIED");
      }

      return host.wait(id);
    },
    async kill(id) {
      const task = parent();

      if (!task.children.has(id) && !(task.owner.program.canManage && task.owner.program.system)) {
        throw new Error("PERMISSION_DENIED");
      }

      return host.kill(id);
    },
  };
}

interface ProcessTable {
  get(pid: number): Runtime;
  exited(result: ExitResult): void;
}

function lifecycle(table: ProcessTable, retainMs: number) {
  const completed = new Map<number, Completed>();
  const waiting = new Set<number>();
  let isClosing = false;

  async function wait(pid: number) {
    const done = completed.get(pid);

    if (done) {
      clearTimeout(done.timer);
      completed.delete(pid);

      return done.outcome;
    }

    const task = table.get(pid);

    if (waiting.has(pid)) {
      throw new Error("BUSY");
    }

    waiting.add(pid);

    return task.result;
  }

  async function kill(pid: number): Promise<ExitResult> {
    if (pid === 1) {
      throw new Error("PERMISSION_DENIED");
    }

    const task = table.get(pid);

    return task.stop("killed", 130);
  }

  function exited(result: ExitResult) {
    const { pid } = result;

    const wasWaiting = waiting.delete(pid);

    if (!wasWaiting && !isClosing) {
      const timer = setTimeout(() => {
        completed.delete(pid);
      }, retainMs);

      completed.set(pid, {
        timer,
        outcome: result,
      });
    }

    table.exited(result);
  }

  return {
    wait,
    kill,
    exited,
    close() {
      isClosing = true;

      for (const { timer } of completed.values()) {
        clearTimeout(timer);
      }

      completed.clear();
    },
  };
}

function kernelInfo(startedAt: number, isClosing: boolean): Process {
  const kernel: Process = {
    startedAt,
    pid: 1,
    parentPid: 0,
    name: "kernel",
    package: "kernel",
    version: "0.1.0",
    state: isClosing ? "stopping" : "running",
    args: [],
    timers: 0,
    handles: [],
  };

  return kernel;
}

export function createKernel(options: KernelOptions = {}): Kernel {
  const startedAt = (options.clock ?? Date.now)();
  const registry = new Map<string, Registration>();
  const active = new Map<number, Runtime>();

  const logs = options.logs ?? createLogBuffer();
  const { logger } = logs;
  const events = createEvents(logger);
  const { notify } = events;

  const resources = createResources(logger, options.permission, (pid) => {
    notify("caps", pid);
  });

  const table = createMounts(snapshot, logs, options.fs, options.bootLog);
  let counter = 1;
  let isClosing = false;
  let hasExited = false;
  let shutdown: Promise<void> | undefined;

  function ps(): Array<Process> {
    if (hasExited) {
      return [];
    }

    const kernel = kernelInfo(startedAt, isClosing);

    const processes = active
      .values()
      .map((item) => item.info())
      .toArray();

    return [kernel, ...processes];
  }

  function snapshot(): SystemState {
    return {
      sequence: events.sequence(),
      processes: ps(),
      mounts: table.mounts(),
      ...resources.state(),
    };
  }

  function register(program: Registration) {
    if (isClosing) {
      throw new Error("UNAVAILABLE");
    }

    if (registry.has(program.name)) {
      throw new Error("CONFLICT");
    }

    registry.set(program.name, program);

    return () => {
      if (registry.get(program.name) === program) {
        registry.delete(program.name);
      }
    };
  }

  const { programs = [], providers = [] } = options;

  for (const program of programs) {
    register(program);
  }

  for (const provider of providers) {
    resources.provide(provider);
  }

  function get(pid: number) {
    const runtime = active.get(pid);

    if (!runtime) {
      throw new Error("NOT_FOUND");
    }

    return runtime;
  }

  const lifetimes = lifecycle(
    {
      get,
      exited(result) {
        active.delete(result.pid);
        notify("exited", result.pid, result);
      },
    },
    options.retainMs ?? 60_000,
  );

  const { wait, kill, exited } = lifetimes;

  function spawn(
    name: string,
    parameters: ReadonlyArray<string> = [],
    input: SpawnOptions = {},
    caller = 1,
  ): Ticket {
    if (isClosing) {
      throw new Error("UNAVAILABLE");
    }

    const registration = registry.get(name);

    if (!registration) {
      throw new Error("NOT_FOUND");
    }

    counter += 1;
    const pid = counter;
    const parentPid = registration.kind === "command" ? caller : 1;

    const task = createProcess(
      {
        registration,
        pid,
        parentPid,
        args: [...parameters],
        options: input,
      },
      {
        options,
        notify,
        exited,
        logger,
        sys: controls(pid, {
          get,
          spawn,
          wait,
          kill,
        }),
        scope: table.scope,
        request: resources.request,
        release: resources.release,
      },
    );

    active.set(pid, task);

    task.owner.signal.addEventListener(
      "abort",
      () => {
        for (const child of active.values()) {
          if (child.parentPid === pid) {
            void child.stop("killed", 130);
          }
        }
      },
      { once: true },
    );

    notify("starting", pid);
    task.start();

    return {
      pid,
      ready: task.ready,
    };
  }

  async function close() {
    isClosing = true;
    lifetimes.close();
    notify("stopping", 1);

    const results = active
      .values()
      .map((task) => task.stop("shutdown", 0))
      .toArray();

    await Promise.all(results);

    try {
      await options.flush?.();
    } finally {
      hasExited = true;

      notify("exited", 1, {
        pid: 1,
        reason: "shutdown",
        code: 0,
      });
    }
  }

  return {
    spawn,
    kill,
    wait,
    ps,
    snapshot,
    register,
    subscribe: (listener) => events.subscribe(listener),
    log(text) {
      logger.info(text);
      notify("log", 1);
    },
    mount(path, adapter) {
      table.mount(path, adapter);
      notify("mounts", 1);
    },
    provide(provider, pid) {
      if (isClosing) {
        throw new Error("UNAVAILABLE");
      }

      const unregister = resources.provide(
        provider,
        pid === undefined ? undefined : get(pid).owner,
      );

      notify("interfaces", pid ?? 1);

      return () => {
        unregister();
        notify("interfaces", pid ?? 1);
      };
    },
    setWindow(pid, id) {
      get(pid).setWindow(id);
    },
    measure(pid, bytes) {
      get(pid).measure(bytes);
    },
    shutdown() {
      shutdown ??= close();

      return shutdown;
    },
  };
}
