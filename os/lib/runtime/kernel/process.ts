import type {
  Runtime,
  Services,
  ProcessStart,
  Cancel,
  ExitResult,
  ProgramContext,
  StopReason,
  Client,
  Delivery,
} from "~/lib/runtime/kernel/types";
import { bounded, cancelAll, channels, empty, noop, silent } from "~/lib/runtime/kernel/io";
import { listeners } from "~/lib/runtime/core";

export function createProcess(launch: ProcessStart, services: Services): Runtime {
  const { registration, pid, parentPid, args, options } = launch;
  const { name } = registration;
  const { machine } = services;
  const controller = new AbortController();
  const { signal } = controller;

  const program = services.host.create(registration, (reason) => {
    void stop(reason);
  });

  const owner: Client = { pid, signal, name, package: registration.package };

  const ready = Promise.withResolvers<boolean>();
  const result = Promise.withResolvers<ExitResult>();
  const { schedule, readyMs, stopMs } = services.options;
  const timers = new Set<Cancel>();
  const subscriptions = new Set<Cancel>();
  const fs = services.scope(pid, signal);
  let cancelDeadline: Cancel = noop;
  const layout = services.machine.layout();
  const messages = listeners<[Delivery]>();

  async function cleanup(outcome: ExitResult) {
    await bounded(() => program.stop(outcome.reason), stopMs, schedule);

    try {
      program.terminate?.();
    } catch {
      services.machine.journal("Host release failed.");
    }

    cancelAll(timers, services.machine.journal);
    cancelAll(subscriptions, services.machine.journal);

    services.exited(outcome);
    result.resolve(outcome);
  }

  function stop(reason: StopReason, code?: number) {
    if (!signal.aborted) {
      const { outcome, children } = machine.stop(pid, reason, code);

      if (!children) {
        return result.promise;
      }

      cancelDeadline();
      ready.resolve(false);
      controller.abort(new Error("CANCELLED"));
      services.release(pid);
      services.stopChildren([...children]);
      void cleanup(outcome);
    }

    return result.promise;
  }

  function crash(error: unknown) {
    if (signal.aborted) {
      return;
    }

    const message = error instanceof Error ? error.message : "Program failed";

    options.stderr?.write(`${name}: ${message}\n`);
    void stop("crash");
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
      machine.timers(pid, timers.size);
    }

    timers.add(cancel);
    machine.timers(pid, timers.size);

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
      return machine.cwd(pid);
    },
    env: {
      ROOT: layout.root,
      HOME: layout.userHome,
      CONFIG_DIR: layout.configDir,
      STATE_DIR: layout.stateDir,
      APPS_DIR: layout.appsDir,
      ...options.env,
    },
    stdin: channels(streams.stdin ?? empty, subscriptions, signal),
    stdout: streams.stdout ?? silent,
    stderr: streams.stderr ?? silent,
    sys: {
      ...services.sys,
      async chdir(path) {
        const target = machine.locate(pid, path);

        machine.chdir(pid, target, (await fs.stat(target)) ?? undefined);
      },
    },
    ready() {
      if (signal.aborted || !machine.ready(pid)) {
        return;
      }

      cancelDeadline();
      ready.resolve(true);
    },
    exit(code) {
      void stop("exit", code);
    },
    request: (key, reason) => services.request(owner, key, reason),
    onMessage(listener) {
      signal.throwIfAborted();
      const cancel = messages.add(listener);

      subscriptions.add(cancel);

      return cancel;
    },
    ...(options.serve && { serve: options.serve.call }),
    reply: options.serve?.reply ?? noop,
  };

  function cancelStart() {
    void stop("killed");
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
      if (machine.timedOut(pid)) {
        void stop("timeout");
      }
    }, readyMs);

    queueMicrotask(() => {
      if (!signal.aborted) {
        void Promise.try(() => program.start(context)).catch(crash);
      }
    });
  }

  return {
    start,
    stop,
    ready: ready.promise,
    result: result.promise,
    deliver(message) {
      if (!signal.aborted) {
        messages.emit(message);
      }
    },
  };
}
