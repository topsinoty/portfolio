import { link, listeners, type Link } from "../../foundation/src/index.ts";
import { remoteFiles, type RemoteFiles } from "../../fs/src/index.ts";
import type { Cancel, Program, ProgramContext, Sys } from "./types.ts";
import type { Initial, ProcessMethods, SystemCalls } from "./channel.ts";
import { capability } from "./handle.ts";

async function isRunning(channel: Link<SystemCalls>, pid: number) {
  try {
    return await channel.call("running", pid);
  } catch {
    return false;
  }
}

function control(channel: Link<SystemCalls>, initial: Initial) {
  let cwd = initial.cwd;
  const jobs = new Map<number, Cancel>();

  const sys: Sys = {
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

export function serveProgram(port: MessagePort, program: Program) {
  const channel = link<SystemCalls>(port);
  const lifetime = new AbortController();
  const data = listeners<[string]>();
  const resize = listeners<[number, number]>();
  const interrupt = listeners<[]>();
  const timers = new Map<number, Cancel>();
  let lastTimer = 0;
  let files: RemoteFiles | undefined;

  function setTimer(callback: Cancel, ms: number) {
    lifetime.signal.throwIfAborted();
    lastTimer += 1;
    const id = lastTimer;

    timers.set(id, callback);
    channel.send("setTimer", id, ms);

    return () => {
      if (timers.delete(id)) {
        channel.send("clearTimer", id);
      }
    };
  }

  channel.signal.addEventListener(
    "abort",
    () => {
      lifetime.abort();
    },
    { once: true },
  );

  channel.expose<ProcessMethods>({
    async start(initial) {
      const { cwd, sys } = control(channel, initial);

      files = remoteFiles(() => channel, initial.status);

      const context: ProgramContext = {
        sys,
        setTimer,
        pid: initial.pid,
        parentPid: initial.parentPid,
        args: initial.args,
        env: initial.env,
        get cwd() {
          return cwd();
        },
        fs: files.fs,
        signal: lifetime.signal,
        stdin: {
          onData: data.add,
          onResize: resize.add,
          onInterrupt: interrupt.add,
        },
        stdout: {
          write(text) {
            channel.send("output", "stdout", text);
          },
        },
        stderr: {
          write(text) {
            channel.send("output", "stderr", text);
          },
        },
        ready() {
          channel.send("ready");
        },
        exit(code) {
          channel.send("exit", code);
        },
        request: async (name, reason) => capability(await channel.call("request", name, reason)),
      };

      await program.start(context);
    },
    async stop(reason) {
      lifetime.abort();
      timers.clear();
      await program.stop(reason);
    },
    data: data.emit,
    resize: resize.emit,
    interrupt: interrupt.emit,
    revision(status) {
      files?.update(status);
    },
    timer(id) {
      const callback = timers.get(id);

      timers.delete(id);
      callback?.();
    },
  });
}
