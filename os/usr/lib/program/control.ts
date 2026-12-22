import type { Link } from "~/usr/lib/runtime/core";
import type { Cancel, Initial, ProgramContext, SystemCalls } from "~/usr/lib/runtime/kernel";

async function isRunning(channel: Link<SystemCalls>, pid: number) {
  try {
    return await channel.call("running", pid);
  } catch {
    return false;
  }
}

export function control(channel: Link<SystemCalls>, initial: Initial) {
  let cwd = initial.cwd;
  const jobs = new Map<number, Cancel>();

  const sys: ProgramContext["sys"] = {
    async chdir(path) {
      cwd = await channel.call("chdir", path);
    },
    async spawn(name, parameters, options = {}) {
      const { signal } = options;

      signal?.throwIfAborted();

      const pid = await channel.call(
        "spawn",
        name,
        parameters,
        options.cwd ?? cwd,
        options.env ?? initial.env,
        options.window,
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

      return {
        pid,
        ready: isRunning(channel, pid),
      };
    },
    async wait(pid) {
      try {
        return await channel.call("wait", pid);
      } finally {
        jobs.get(pid)?.();
        jobs.delete(pid);
      }
    },
    kill: (pid) => channel.call("kill", pid),
  };

  return {
    sys,
    cwd: () => cwd,
  };
}
