import type {
  Runtime,
  Services,
  ProcessStart,
  Cancel,
  ExitResult,
  ProgramContext,
  StopReason,
  Client,
} from "~/usr/lib/runtime/kernel/types";
import { normalize } from "~/usr/lib/runtime/core";
import { bounded, cancelAll, channels, empty, noop, silent } from "~/usr/lib/runtime/kernel/io";

export function createProcess(launch: ProcessStart, services: Services): Runtime {
  const { registration, pid, parentPid, args, options } = launch;
  const { name } = registration;
  const { machine } = services;
  const controller = new AbortController();
  const { signal } = controller;

  const program = services.host.create(registration, (reason) => {
    void stop(reason, 1);
  });

  const owner: Client = {
    pid,
    signal,
    name,
    package: registration.package,
  };

  const ready = Promise.withResolvers<boolean>();
  const result = Promise.withResolvers<ExitResult>();
  const { schedule, readyMs, stopMs } = services.options;
  const timers = new Set<Cancel>();
  const subscriptions = new Set<Cancel>();
  const fs = services.scope(pid, signal);
  let cancelDeadline: Cancel = noop;
  const { home } = services.options;

  async function cleanup(reason: StopReason, code: number) {
    await bounded(() => program.stop(reason), stopMs, schedule);

    try {
      program.terminate?.();
    } catch {
      services.logger.warn("Host release failed.");
    }

    cancelAll(timers, services.logger);
    cancelAll(subscriptions, services.logger);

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
      const children = machine.stop({
        pid,
        reason,
        code,
      });

      if (!children) {
        return result.promise;
      }

      cancelDeadline();
      ready.resolve(false);
      controller.abort(new Error("CANCELLED"));
      services.release(pid);
      services.stopChildren(children);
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
      machine.timers(pid, timers.size);
      services.notify("caps", pid);
    }

    timers.add(cancel);
    machine.timers(pid, timers.size);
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
      return machine.cwd(pid);
    },
    env: {
      HOME: home,
      ...options.env,
    },
    stdin: channels(streams.stdin ?? empty, subscriptions, signal),
    stdout: streams.stdout ?? silent,
    stderr: streams.stderr ?? silent,
    sys: {
      ...services.sys,
      async chdir(path) {
        const target = normalize(path, machine.cwd(pid));
        const item = await fs.stat(target);

        if (item?.type !== "directory") {
          throw new Error("NOT_DIRECTORY");
        }

        machine.chdir(pid, target);
        services.notify("cwd", pid);
      },
    },
    ready() {
      if (signal.aborted || !machine.ready(pid)) {
        return;
      }

      cancelDeadline();
      services.notify("running", pid);
      ready.resolve(true);
    },
    exit(code) {
      void stop(
        "exit",
        Number.isSafeInteger(code) && code >= -2_147_483_648 && code <= 2_147_483_647 ? code : 1,
      );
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
      if (machine.timedOut(pid)) {
        void stop("timeout", 1);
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
  };
}
