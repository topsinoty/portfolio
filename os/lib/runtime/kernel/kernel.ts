import type {
  Cancel,
  ExitResult,
  Kernel,
  KernelPorts,
  Runtime,
  SpawnOptions,
  Ticket,
} from "~/lib/runtime/kernel/types";
import { createPrograms } from "~/lib/runtime/kernel/programs";
import { createMounts } from "~/lib/runtime/kernel/mounts";
import { createProcess } from "~/lib/runtime/kernel/process";
import { createResources } from "~/lib/runtime/kernel/resources";
import { createEvents } from "~/lib/runtime/kernel/events";
import { listeners } from "~/lib/runtime/core";
import { empty } from "~/lib/runtime/kernel/io";

export function kernelCore(options: KernelPorts): Kernel {
  const { host } = options;

  function journal(line: string) {
    machine.journal(line);
    options.journaled?.(line);
  }

  const events = createEvents(journal);
  const { machine, register, launch } = createPrograms(options, events.publish);
  const active = new Map<number, Runtime>();
  const retained = new Map<number, Cancel>();
  const pipes = new Map<number, (data: string) => void>();
  const resources = createResources(machine, journal, options.permission);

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

  function exited({ pid }: ExitResult) {
    active.delete(pid);
    pipes.delete(pid);

    if (!machine.complete(pid)) {
      return;
    }

    const cancel = options.schedule(() => {
      retained.delete(pid);
      machine.forget(pid);
    }, options.retainMs);

    retained.set(pid, cancel);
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

  function piped(child: number, parent: number): SpawnOptions {
    const data = listeners<[string]>();
    const output = {
      write(text: string) {
        active.get(parent)?.deliver({ tag: "child", val: { pid: child, data: text } });
      },
    };

    pipes.set(child, data.emit);

    return { stdin: { ...empty, onData: data.add }, stdout: output, stderr: output };
  }

  function write(caller: number, pid: number, data: string) {
    if (!machine.pipe(caller, pid)) {
      throw new Error("PERMISSION_DENIED");
    }

    pipes.get(pid)?.(data);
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
          options: input.stdio === "pipe" ? { ...input, ...piped(pid, caller) } : input,
        },
        {
          machine,
          options,
          host,
          exited,
          sys: {
            spawn: (program, values, settings) =>
              Promise.try(spawn, program, values, settings, pid),
            wait: (id) => wait(id, pid),
            kill: (id) => kill(id, pid),
            write: async (id, data) => {
              await Promise.try(write, pid, id, data);
            },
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
      task.start();

      return { pid, ready: task.ready };
    } catch (error) {
      exited(machine.stop(pid, "crash").outcome);
      throw error;
    }
  }

  async function close() {
    const result = machine.stop(1, "shutdown").outcome;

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
      journal(text);
    },
    deliver(pid, message) {
      active.get(pid)?.deliver(message);
    },
    mount(path, adapter) {
      table.mount(path, adapter);
    },
    provide(provider, pid) {
      return resources.provide(provider, pid);
    },
    measure(pid, bytes) {
      machine.measure(pid, bytes);
    },
    shutdown() {
      shutdown ??= close();

      return shutdown;
    },
  };
}
