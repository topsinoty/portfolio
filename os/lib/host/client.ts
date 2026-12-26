import { link } from "~/lib/runtime/core/port";
import { listeners } from "~/lib/runtime/core";
import { remoteFiles } from "~/lib/runtime/filesystem/port";
import type { RemoteFiles } from "~/lib/runtime/filesystem";
import type {
  Cancel,
  Delivery,
  ProcessMethods,
  Program,
  ProgramContext,
  SystemCalls,
} from "~/lib/runtime/kernel";
import { capability } from "~/lib/host/handle";
import { control } from "~/lib/host/control";

export function serveProgram(port: MessagePort, program: Program) {
  const channel = link<SystemCalls>(port);
  const lifetime = new AbortController();
  const data = listeners<[string]>();
  const resize = listeners<[number, number]>();
  const interrupt = listeners<[]>();
  const messages = listeners<[Delivery]>();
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
        stdin: { onData: data.add, onResize: resize.add, onInterrupt: interrupt.add },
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
        request: async (name, reason) => capability(await channel.remote.request(name, reason)),
        onMessage: messages.add,
        ...(initial.serve && { serve: initial.serve }),
        reply(answer) {
          channel.send("reply", answer);
        },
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
    message: messages.emit,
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
