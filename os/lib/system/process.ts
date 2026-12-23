import * as z from "zod/mini";
import type { shell } from "@packages/shell";
import { call, type ProgramContext } from "~/lib/program";

export type Call = shell.Call;
export type Reply = shell.Reply;

const workspace = z.object({
  baseRelease: z.string(),
  changes: z.number(),
  backend: z.enum(["memory", "http", "opfs", "indexeddb"]),
});

async function spawn(
  context: ProgramContext,
  request: Extract<Call, { tag: "spawn" }>["val"],
): Promise<Reply> {
  const { cwd, env, stdin, stdout, stderr } = context;

  const ticket = await context.sys.spawn(request.path, request.args, {
    cwd: request.cwd || cwd,
    env: {
      ...env,
      ...Object.fromEntries(request.env),
    },
    stdin,
    stdout,
    stderr,
  });

  return {
    tag: "spawned",
    val: ticket.pid,
  };
}

function exited(outcome: Readonly<{ code: number }>): Reply {
  return {
    tag: "exited",
    val: outcome.code,
  };
}

const fileTags = ["status", "stat", "read", "list", "write"] satisfies Array<Call["tag"]>;

type FileCall = Extract<Call, { tag: (typeof fileTags)[number] }>;

function isFileCall(message: Call): message is FileCall {
  return fileTags.some((tag) => tag === message.tag);
}

async function files(context: ProgramContext, message: FileCall): Promise<Reply> {
  const { fs } = context;

  switch (message.tag) {
    case "status": {
      return {
        tag: "status",
        val: fs.status(),
      };
    }

    case "stat": {
      return {
        tag: "info",
        val: (await fs.stat(message.val)) ?? undefined,
      };
    }

    case "read": {
      return {
        tag: "bytes",
        val: await fs.read(message.val),
      };
    }

    case "list": {
      return {
        tag: "entries",
        val: await fs.list(message.val),
      };
    }

    case "write": {
      return {
        tag: "revision",
        val: await fs.write(message.val.path, message.val.bytes),
      };
    }
  }
}

async function processes(
  context: ProgramContext,
  message: Exclude<Call, FileCall>,
): Promise<Reply> {
  const { sys } = context;

  switch (message.tag) {
    case "clock": {
      return {
        tag: "clock",
        val: {
          now: Date.now(),
          time: new Date().toTimeString().slice(0, 5),
        },
      };
    }

    case "workspace": {
      return {
        tag: "workspace",
        val: workspace.parse(await call(context, "workspace@1", "status")),
      };
    }

    case "spawn": {
      return spawn(context, message.val);
    }

    case "wait": {
      return exited(await sys.wait(message.val));
    }

    case "kill": {
      return exited(await sys.kill(message.val));
    }

    case "chdir": {
      await sys.chdir(message.val);

      return {
        tag: "cwd",
        val: context.cwd,
      };
    }
  }
}

export async function system(context: ProgramContext, message: Call): Promise<Reply> {
  return isFileCall(message) ? files(context, message) : processes(context, message);
}
