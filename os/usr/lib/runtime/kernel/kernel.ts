import type {
  Cancel,
  ExitResult,
  Kernel,
  KernelPorts,
  Runtime,
  SpawnOptions,
  Ticket,
} from "~/usr/lib/runtime/kernel/types";
import { createPrograms } from "~/usr/lib/runtime/kernel/programs";
import { createMounts } from "~/usr/lib/runtime/kernel/mounts";
import { createProcess } from "~/usr/lib/runtime/kernel/process";
import { createResources } from "~/usr/lib/runtime/kernel/resources";
import { createEvents } from "~/usr/lib/runtime/kernel/events";

export function kernelCore(options: KernelPorts): Kernel {
  const { logs, host } = options;
  const { logger } = logs;
  const { machine, register, launch } = createPrograms(options);
  const active = new Map<number, Runtime>();
  const retained = new Map<number, Cancel>();
  const events = createEvents(machine, logger);
  const { notify } = events;

  const resources = createResources(machine, logger, options.permission, (pid) => {
    notify("caps", pid);
  });

  const table = createMounts(machine, options);
  let shutdown: Promise<void> | undefined;

  for (const provider of options.providers) {
    resources.provide(provider);
  }

  function get(pid: number) {
    const task = active.get(pid);

    if (!task) {
      throw new Error("NOT_FOUND");
    }

    return task;
  }

  function exited(result: ExitResult) {
    const { pid } = result;

    active.delete(pid);

    if (machine.complete(pid)) {
      const cancel = options.schedule(() => {
        retained.delete(pid);
        machine.forget(pid);
      }, options.retainMs);

      retained.set(pid, cancel);
    }

    notify("exited", pid, result);
  }

  async function wait(pid: number, caller = 1) {
    const result = machine.wait(caller, pid);

    if (result) {
      retained.get(pid)?.();
      retained.delete(pid);

      return result;
    }

    return get(pid).result;
  }

  async function kill(pid: number, caller = 1) {
    machine.kill(caller, pid);

    return get(pid).stop("killed");
  }

  function spawn(
    name: string,
    parameters: ReadonlyArray<string> = [],
    input: SpawnOptions = {},
    caller = 1,
  ): Ticket {
    const { pid, parentPid, registration } = launch(caller, name, parameters, input);

    try {
      const task = createProcess(
        {
          registration,
          pid,
          parentPid,
          args: [...parameters],
          options: input,
        },
        {
          machine,
          options,
          host,
          notify,
          exited,
          logger,
          sys: {
            spawn: (program, values, settings) =>
              Promise.try(spawn, program, values, settings, pid),
            wait: (id) => wait(id, pid),
            kill: (id) => kill(id, pid),
          },
          scope: table.scope,
          request: resources.request,
          release: (id) => {
            resources.release(id);
          },
          stopChildren(children) {
            for (const child of children) {
              void active.get(child)?.stop("killed");
            }
          },
        },
      );

      active.set(pid, task);
      notify("starting", pid);
      task.start();

      return {
        pid,
        ready: task.ready,
      };
    } catch (error) {
      exited(machine.stop(pid, "crash").outcome);
      throw error;
    }
  }

  async function close() {
    const result = machine.stop(1, "shutdown").outcome;

    notify("stopping", 1);

    for (const cancel of retained.values()) {
      cancel();
    }

    retained.clear();

    try {
      await Promise.all(active.values().map((task) => task.stop("shutdown")));
      await options.flush?.();
    } finally {
      resources.release(1);
      exited(result);
    }
  }

  return {
    spawn,
    kill,
    wait,
    register,
    snapshot: table.snapshot,
    ps: () => machine.ps(),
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
      const unregister = resources.provide(provider, pid);

      notify("interfaces", pid ?? 1);

      return () => {
        unregister();
        notify("interfaces", pid ?? 1);
      };
    },
    setWindow(pid, id) {
      machine.window(pid, id);
      notify("caps", pid);
    },
    measure(pid, bytes) {
      machine.measure(pid, bytes);
      notify("caps", pid);
    },
    shutdown() {
      shutdown ??= close();

      return shutdown;
    },
  };
}
