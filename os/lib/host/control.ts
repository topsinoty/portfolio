import type { Link } from "~/lib/runtime/core";
import type { Cancel, Initial, ProgramContext, SystemCalls } from "~/lib/runtime/kernel";

async function isRunning(channel: Link<SystemCalls>, pid: number) {
  try {
    return await channel.remote.running(pid);
  } catch {
    return false;
  }
}

export function control(channel: Link<SystemCalls>, initial: Initial) {
  let cwd = initial.cwd;
  const jobs = new Map<number, Cancel>();

  const sys: ProgramContext["sys"] = {
    async chdir(path) {
      cwd = await channel.remote.chdir(path);
    },
    async spawn(name, parameters, options = {}) {
      const { signal } = options;

      signal?.throwIfAborted();

      const pid = await channel.remote.spawn(
        name,
        parameters,
        options.cwd ?? cwd,
        options.env ?? initial.env,
        options.window,
        options.stdio,
      );

      if (signal) {
        const cancel = () => {
          channel.send("cancel", pid);
        };

        signal.addEventListener("abort", cancel, { once: true });

        jobs.set(pid, () => {
          signal.removeEventListener("abort", cancel);
        });

        if (signal.aborted) {
          cancel();
        }
      }

      return { pid, ready: isRunning(channel, pid) };
    },
    async wait(pid) {
      try {
        return await channel.remote.wait(pid);
      } finally {
        jobs.get(pid)?.();
        jobs.delete(pid);
      }
    },
    kill: (pid) => channel.remote.kill(pid),
    write: (pid, data) => channel.remote.pipe(pid, data),
  };

  return { sys, cwd: () => cwd };
}
