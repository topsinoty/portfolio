import * as z from "zod/mini";
import { missing } from "~/lib/runtime/filesystem/missing";
import { call, type ProgramContext } from "~/lib/host";

export const serviceCall = z.strictObject({
  id: z.int(),
  interface: z.string(),
  method: z.string(),
  args: z.string(),
});

export const fileRequest = z.strictObject({
  id: z.int(),
  op: z.enum(["read", "write", "list", "stat", "mkdir", "remove"]),
  path: z.string(),
  value: z.optional(z.instanceof(Uint8Array)),
});

const pid = z.object({ pid: z.int() });

const words = z.array(z.string());

const environment = z.record(z.string(), z.string());

const spawnRequest = z.object({
  program: z.string(),
  args: z.optional(words),
  stdio: z.optional(z.enum(["inherit", "pipe"])),
  cwd: z.optional(z.string()),
  env: z.optional(environment),
});

type Bindings = () => Promise<unknown>;

export async function perform(
  { fs }: ProgramContext,
  { op, path, value }: z.infer<typeof fileRequest>,
) {
  switch (op) {
    case "read": {
      return { tag: "bytes", val: await fs.read(path) };
    }

    case "write": {
      await fs.write(path, value ?? new Uint8Array());

      return { tag: "none" };
    }

    case "list": {
      return { tag: "entries", val: await fs.list(path) };
    }

    case "stat": {
      const info = await fs.stat(path);

      return { tag: "info", val: info === missing ? undefined : info };
    }

    case "mkdir": {
      await fs.mkdir(path);

      return { tag: "none" };
    }

    case "remove": {
      await fs.remove(path);

      return { tag: "none" };
    }
  }
}

async function system(context: ProgramContext, method: string, input: unknown, list: Bindings) {
  const { sys } = context;

  switch (method) {
    case "spawn": {
      const request = spawnRequest.parse(input);
      const ticket = await sys.spawn(request.program, request.args ?? [], {
        stdio: request.stdio ?? "inherit",
        ...(request.cwd !== undefined && { cwd: request.cwd }),
        ...(request.env !== undefined && { env: { ...context.env, ...request.env } }),
      });

      return ticket.pid;
    }

    case "wait": {
      return sys.wait(pid.parse(input).pid);
    }

    case "kill": {
      return sys.kill(pid.parse(input).pid);
    }

    case "write": {
      const { pid: target, data } = z.object({ pid: z.int(), data: z.string() }).parse(input);

      return sys.write(target, data);
    }

    case "chdir": {
      await sys.chdir(z.object({ path: z.string() }).parse(input).path);

      return context.cwd;
    }

    case "bindings": {
      return list();
    }

    case "clock": {
      return { now: Date.now(), time: new Date().toTimeString().slice(0, 5) };
    }
  }

  throw new Error(`NOT_FOUND: os@1.${method}`);
}

export async function service(
  context: ProgramContext,
  request: z.infer<typeof serviceCall>,
  bindings: Bindings,
) {
  const parameters: unknown = JSON.parse(request.args);
  const result =
    request.interface === "os@1"
      ? await system(context, request.method, parameters, bindings)
      : await call(context, request.interface, request.method, parameters);

  return { tag: "json", val: result === undefined ? "null" : JSON.stringify(result) };
}
