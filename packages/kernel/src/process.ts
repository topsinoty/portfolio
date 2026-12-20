import type { FileSystem } from "../../fs/src/index.ts";
import { normalize, type Logger } from "../../foundation/src/index.ts";
import type { Owner } from "./resources.ts";
import type {
  Cancel,
  ExitResult,
  Handle,
  Input,
  KernelOptions,
  Process,
  ProgramContext,
  Registration,
  SpawnOptions,
  StopReason,
  Sys,
  SystemEvent,
} from "./types.ts";

export interface Runtime {
  readonly owner: Owner;
  readonly ready: Promise<boolean>;
  readonly result: Promise<ExitResult>;
  readonly parentPid: number;
  readonly children: Set<number>;
  info(): Process;
  start(): void;
  stop(reason: StopReason, code: number): Promise<ExitResult>;
  setWindow(id?: string): void;
  measure(bytes: number): void;
}
interface Services {
  readonly logger: Logger;
  readonly options: KernelOptions;
  readonly sys: Omit<Sys, "chdir">;
  scope(program: Registration, signal: AbortSignal): FileSystem;
  notify(kind: SystemEvent["kind"], pid: number): void;
  request(owner: Owner, name: string, reason?: string): Promise<Handle>;
  release(owner: Owner): void;
  exited(result: ExitResult): void;
}
interface Launch {
  readonly registration: Registration;
  readonly pid: number;
  readonly parentPid: number;
  readonly args: ReadonlyArray<string>;
  readonly options: SpawnOptions;
}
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

async function bounded(operation: () => void | Promise<void>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const limit = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => {
      resolve(undefined);
    }, ms);
  });

  try {
    await Promise.race([Promise.try(operation), limit]);
  } catch {
    return;
  } finally {
    clearTimeout(timer);
  }
}

export function createProcess(launch: Launch, services: Services): Runtime {
  const { registration, pid, parentPid, args, options } = launch;
  const { name, version, memory } = registration;
  const controller = new AbortController();
  const { signal } = controller;
  const program = registration.create();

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
  const startedAt = (services.options.clock ?? Date.now)();
  const timers = new Set<Cancel>();
  const subscriptions = new Set<Cancel>();
  const children = new Set<number>();
  const fs = services.scope(registration, signal);
  let state: Process["state"] = "starting";
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let windowId: string | undefined;
  let measuredBytes: number | undefined;
  let cwd = normalize(options.cwd ?? "/home/visitor");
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
    await bounded(() => program.stop(reason), services.options.stopMs ?? 2000);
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
      clearTimeout(deadline);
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

    const id = setTimeout(() => {
      cancel();

      if (!signal.aborted) {
        void Promise.try(callback).catch(crash);
      }
    }, ms);

    function cancel() {
      if (!timers.delete(cancel)) {
        return;
      }

      clearTimeout(id);
      services.notify("caps", pid);
    }

    timers.add(cancel);
    services.notify("caps", pid);

    return cancel;
  }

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
    stdin: channels(options.stdin ?? empty, subscriptions, signal),
    stdout: options.stdout ?? silent,
    stderr: options.stderr ?? silent,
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

      clearTimeout(deadline);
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

    deadline = setTimeout(() => {
      void stop("timeout", 1);
    }, services.options.readyMs ?? 10_000);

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
