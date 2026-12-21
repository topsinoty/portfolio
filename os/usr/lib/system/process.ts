import * as z from "zod/mini";
import type { Call, Reply } from "@packages/core";
import { invoke, type ProgramContext } from "~/usr/lib/program";
import { perform } from "~/usr/lib/system/call";

type Spawn = Extract<Call, { spawn: unknown }>["spawn"];

const workspace = z.object({
  baseRelease: z.string(),
  changes: z.number(),
  backend: z.enum(["memory", "http", "node", "opfs", "indexeddb"]),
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
    spawned: {
      pid: ticket.pid,
      ...(request.graphical && { ready: await ticket.ready }),
    },
  };
}

async function logout(context: ProgramContext): Promise<Reply> {
  const handle = await context.request("desktop@1");

  try {
    await handle.call("logout");
  } finally {
    handle.close();
  }

  return "done";
}

async function named(context: ProgramContext, call: Extract<Call, string>): Promise<Reply> {
  switch (call) {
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
      return { workspace: workspace.parse(await invoke(context, "workspace@1", "status")) };
    }

    case "logout": {
      return logout(context);
    }

    case "status": {
      return perform(context.fs, call);
    }
  }
}

async function structured(context: ProgramContext, call: Exclude<Call, string>): Promise<Reply> {
  if ("spawn" in call) {
    return spawn(context, call.spawn);
  }

  if ("chdir" in call) {
    await context.sys.chdir(call.chdir.path);

    return { cwd: context.cwd };
  }

  if ("wait" in call || "kill" in call) {
    const outcome = await ("wait" in call
      ? context.sys.wait(call.wait.pid)
      : context.sys.kill(call.kill.pid));

    return { exited: { code: outcome.code } };
  }

  return perform(context.fs, call);
}

export async function system(context: ProgramContext, call: Call): Promise<Reply> {
  return typeof call === "string" ? named(context, call) : structured(context, call);
}
