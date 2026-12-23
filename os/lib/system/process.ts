import * as z from "zod/mini";
import type { Call, Reply } from "~/lib/runtime/core";
import { call, type ProgramContext } from "~/lib/program";
import { perform } from "~/lib/system/call";

type Spawn = Extract<Call, { spawn: unknown }>["spawn"];

const workspace = z.object({
  baseRelease: z.string(),
  changes: z.number(),
  backend: z.enum(["memory", "http", "opfs", "indexeddb"]),
});

async function spawn(context: ProgramContext, request: Spawn): Promise<Reply> {
  const { cwd, env, stdin, stdout, stderr } = context;

  const ticket = await context.sys.spawn(request.path, request.args, {
    cwd: request.cwd || cwd,
    env: {
      ...env,
      ...request.env,
    },
    stdin,
    stdout,
    stderr,
  });

  return {
    spawned: { pid: ticket.pid },
  };
}

async function named(context: ProgramContext, message: Extract<Call, string>): Promise<Reply> {
  switch (message) {
    case "clock": {
      const time = new Date().toTimeString().slice(0, 5);

      return {
        clock: {
          now: Date.now(),
          time,
        },
      };
    }

    case "workspace": {
      return { workspace: workspace.parse(await call(context, "workspace@1", "status")) };
    }

    case "status": {
      return perform(context.fs, message);
    }
  }
}

async function structured(context: ProgramContext, message: Exclude<Call, string>): Promise<Reply> {
  if ("spawn" in message) {
    return spawn(context, message.spawn);
  }

  if ("chdir" in message) {
    await context.sys.chdir(message.chdir.path);

    return { cwd: context.cwd };
  }

  if ("wait" in message || "kill" in message) {
    const outcome = await ("wait" in message
      ? context.sys.wait(message.wait.pid)
      : context.sys.kill(message.kill.pid));

    return { exited: { code: outcome.code } };
  }

  return perform(context.fs, message);
}

export async function system(context: ProgramContext, message: Call): Promise<Reply> {
  return typeof message === "string" ? named(context, message) : structured(context, message);
}
