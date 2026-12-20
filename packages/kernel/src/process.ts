import type { FileSystem } from "../../fs/src/index.ts";
import { normalize, type Logger } from "../../core/src/index.ts";
import type { Owner } from "./resources.ts";
import type { ProgramHost } from "./host.ts";
import type {
  Cancel,
  ExitResult,
  Handle,
  Input,
  ProcessPolicy,
  Schedule,
  Process,
  ProgramContext,
  Registration,
  SpawnOptions,
  StopReason,
  Sys,
  SystemEvent,
} from "./types.ts";

export type Runtime = Readonly<{
  owner: Owner;
  ready: Promise<boolean>;
  result: Promise<ExitResult>;
  parentPid: number;
  children: Set<number>;
  info(): Process;
  start(): void;
  stop(reason: StopReason, code: number): Promise<ExitResult>;
  setWindow(id?: string): void;
  measure(bytes: number): void;
}>;
type Services = Readonly<{
  logger: Logger;
  options: ProcessPolicy;
  host: ProgramHost;
  sys: Omit<Sys, "chdir">;
  scope(program: Registration, signal: AbortSignal): FileSystem;
  notify(kind: SystemEvent["kind"], pid: number): void;
  request(owner: Owner, name: string, reason?: string): Promise<Handle>;
  release(owner: Owner): void;
  exited(result: ExitResult): void;
}>;
type Launch = Pick<ProgramContext, "pid" | "parentPid" | "args"> &
  Readonly<{
    registration: Registration;
    options: SpawnOptions;
  }>;
const noop = () => undefined;

function noInput() {
  return noop;
}

const empty: Input = {
  onData: noInput,
  onResize: noInput,
  onInterrupt: noInput,
};

const silent = { write: () => undefined };

function cancelAll(items: Set<Cancel>, logger: Logger) {
  for (const cancel of items) {
    try {
      cancel();
    } catch {
      logger.warn("A process subscription could not be revoked.");
    }
  }

  items.clear();
}

function channels(input: Input, subscriptions: Set<Cancel>, signal: AbortSignal): Input {
  function listen(open: () => Cancel) {
    signal.throwIfAborted();
    const close = open();

    subscriptions.add(close);

    return () => {
      if (subscriptions.delete(close)) {
        close();
      }
    };
  }

  return {
    onData: (callback) => listen(() => input.onData(callback)),
    onResize: (callback) => listen(() => input.onResize(callback)),
    onInterrupt: (callback) => listen(() => input.onInterrupt(callback)),
  };
}

async function bounded(
  operation: () => void | Promise<void>,
  ms: number,
  schedule: Schedule,
): Promise<void> {
  let cancel: Cancel = noop;

  const limit = new Promise<undefined>((resolve) => {
    cancel = schedule(() => {
      resolve(undefined);
    }, ms);
  });

  try {
    await Promise.race([Promise.try(operation), limit]);
  } catch {
    return;
  } finally {
    cancel();
  }
}

export function createProcess(launch: Launch, services: Services): Runtime {
  const { registration, pid, parentPid, args, options } = launch;
  const { name, version, memory } = registration;
  const controller = new AbortController();
  const { signal } = controller;

  const program = services.host.create(registration, (reason) => {
    void stop(reason, 1);
  });

  const owner: Owner = {
    pid,
    signal,
    name,
    program: registration,
    package: registration.package,
    handles: new Map(),
  };

  const ready = Promise.withResolvers<boolean>();
  const result = Promise.withResolvers<ExitResult>();
  const { schedule, clock, readyMs, stopMs } = services.options;
  const startedAt = clock();
  const timers = new Set<Cancel>();
  const subscriptions = new Set<Cancel>();
  const children = new Set<number>();
  const fs = services.scope(registration, signal);
  let state: Process["state"] = "starting";
  let cancelDeadline: Cancel = noop;
  let windowId: string | undefined;
  let measuredBytes: number | undefined;
  let cwd = normalize(options.cwd ?? services.options.cwd);
  const publicArguments = registration.publicArgs?.(args) ?? [];

  function info(): Process {
    return {
      pid,
      parentPid,
      name,
      version,
      startedAt,
      state,
      package: registration.package,
      args: [...publicArguments],
      handles: owner.handles.values().toArray(),
      timers: timers.size,
      ...(windowId && { window: windowId }),
      ...(memory && { declaredMemory: memory }),
      ...(measuredBytes !== undefined && { measuredBytes }),
    };
  }

  async function cleanup(reason: StopReason, code: number) {
    await bounded(() => program.stop(reason), stopMs, schedule);

    try {
      program.terminate?.();
    } catch {
      services.logger.warn("Host release failed.");
    }

    cancelAll(timers, services.logger);
    cancelAll(subscriptions, services.logger);
    services.release(owner);
    state = "exited";

    const outcome = Object.freeze({
      pid,
      reason,
      code,
    });

    services.exited(outcome);
    result.resolve(outcome);
  }

  function stop(reason: StopReason, code: number) {
    if (!signal.aborted) {
      state = "stopping";
      cancelDeadline();
      ready.resolve(false);
      controller.abort(new Error("CANCELLED"));
      services.notify("stopping", pid);
      void cleanup(reason, code);
    }

    return result.promise;
  }

  function crash(error: unknown) {
    if (signal.aborted) {
      return;
    }

    const message = error instanceof Error ? error.message : "Program failed";

    options.stderr?.write(`${name}: ${message}\n`);
    void stop("crash", 1);
  }

  function setTimer(callback: Cancel, ms: number) {
    signal.throwIfAborted();

    const stopTimer = schedule(() => {
      cancel();

      if (!signal.aborted) {
        void Promise.try(callback).catch(crash);
      }
    }, ms);

    function cancel() {
      if (!timers.delete(cancel)) {
        return;
      }

      stopTimer();
      services.notify("caps", pid);
    }

    timers.add(cancel);
    services.notify("caps", pid);

    return cancel;
  }

  const streams = registration.streams?.(pid, signal) ?? options;

  const context: ProgramContext = {
    pid,
    parentPid,
    fs,
    signal,
    setTimer,
    args: [...args],
    get cwd() {
      return cwd;
    },
    env: { ...options.env },
    stdin: channels(streams.stdin ?? empty, subscriptions, signal),
    stdout: streams.stdout ?? silent,
    stderr: streams.stderr ?? silent,
    sys: {
      ...services.sys,
      async chdir(path) {
        if (!registration.canChdir || !registration.system) {
          throw new Error("PERMISSION_DENIED");
        }

        const target = normalize(path, cwd);
        const item = await fs.stat(target);

        if (item?.type !== "directory") {
          throw new Error("NOT_DIRECTORY");
        }

        cwd = target;
      },
    },
    ready() {
      if (state !== "starting") {
        return;
      }

      cancelDeadline();
      state = "running";
      services.notify("running", pid);
      ready.resolve(true);
    },
    exit(code) {
      void stop("exit", Number.isSafeInteger(code) ? code : 1);
    },
    request: (key, reason) => services.request(owner, key, reason),
  };

  function cancelStart() {
    void stop("killed", 130);
  }

  function start() {
    if (signal.aborted || options.signal?.aborted) {
      cancelStart();

      return;
    }

    if (options.signal) {
      options.signal.addEventListener("abort", cancelStart, { once: true });
      subscriptions.add(() => options.signal?.removeEventListener("abort", cancelStart));
    }

    cancelDeadline = schedule(() => {
      void stop("timeout", 1);
    }, readyMs);

    queueMicrotask(() => {
      if (!signal.aborted) {
        void Promise.try(() => program.start(context)).catch(crash);
      }
    });
  }

  return {
    owner,
    children,
    info,
    parentPid,
    start,
    stop,
    ready: ready.promise,
    result: result.promise,
    setWindow(id) {
      windowId = id;
      services.notify("caps", pid);
    },
    measure(bytes) {
      if (!Number.isSafeInteger(bytes) || bytes < 0) {
        throw new Error("INVALID_SIZE");
      }

      measuredBytes = bytes;
      services.notify("caps", pid);
    },
  };
}
