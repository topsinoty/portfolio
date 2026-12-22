import type {
  ProcessMethods,
  Cancel,
  ProgramContext,
  Ticket,
} from "~/usr/lib/runtime/kernel/types";
import { fileMethods } from "~/usr/lib/runtime/filesystem";
import type { Link } from "~/usr/lib/runtime/core";
import { grant } from "~/usr/lib/runtime/kernel/handle";

export function systemCalls(context: ProgramContext, process: Link<ProcessMethods>) {
  const { stdin, stdout, stderr, sys, signal } = context;
  const timers = new Map<number, Cancel>();
  const children = new Map<number, Ticket>();

  stdin.onData((data) => {
    process.send("data", data);
  });

  stdin.onResize((columns, rows) => {
    process.send("resize", columns, rows);
  });

  stdin.onInterrupt(() => {
    process.send("interrupt");
  });

  return {
    ...fileMethods(context.fs),
    ready: () => {
      context.ready();
    },
    exit: (code: number) => {
      context.exit(code);
    },
    output(kind: "stdout" | "stderr", text: string) {
      if (!signal.aborted) {
        (kind === "stdout" ? stdout : stderr).write(text);
      }
    },
    async chdir(path: string) {
      await sys.chdir(path);

      return context.cwd;
    },
    async spawn(
      name: string,
      parameters: ReadonlyArray<string>,
      cwd: string,
      environment: Record<string, string>,
      window?: string,
    ) {
      const ticket = await sys.spawn(name, parameters, {
        ...(window !== undefined && { window }),
        env: environment,
        cwd,
        stdin,
        stdout,
        stderr,
      });

      children.set(ticket.pid, ticket);

      return ticket.pid;
    },
    async running(pid: number) {
      const ticket = children.get(pid);

      children.delete(pid);

      return ticket ? ticket.ready : false;
    },
    wait: (pid: number) => sys.wait(pid),
    kill: (pid: number) => sys.kill(pid),
    async cancel(pid: number) {
      try {
        await sys.kill(pid);
      } catch {
        return;
      }
    },
    async request(name: string, reason?: string) {
      return grant(await context.request(name, reason), signal);
    },
    setTimer(id: number, ms: number) {
      const cancel = context.setTimer(() => {
        timers.delete(id);
        process.send("timer", id);
      }, ms);

      timers.set(id, cancel);
    },
    clearTimer(id: number) {
      timers.get(id)?.();
      timers.delete(id);
    },
  };
}
