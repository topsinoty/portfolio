import * as z from "zod/mini";
import { messageOf } from "~/lib/runtime/core";
import { missing } from "~/lib/runtime/filesystem/missing";
import { call, serveProgram, type Program, type ProgramContext } from "~/lib/program";

const instance = z.custom<{ step(message: unknown): unknown }>(
  (value) => typeof value === "object" && Boolean(value) && "step" in new Object(value),
);

const appModule = z.object({
  app: z.object({
    Instance: z.custom<{ create(): unknown }>(
      (value) => typeof value === "function" && "create" in value,
    ),
  }),
});

const serviceCall = z.strictObject({
  id: z.int(),
  interface: z.string(),
  method: z.string(),
  args: z.string(),
});

const file = z.strictObject({
  id: z.int(),
  op: z.enum(["read", "write", "list", "stat", "mkdir", "remove"]),
  path: z.string(),
  value: z.optional(z.instanceof(Uint8Array)),
});

const writeEffect = z.strictObject({
  tag: z.literal("write"),
  val: z.string(),
});

const exitEffect = z.strictObject({
  tag: z.literal("exit"),
  val: z.int(),
});

const callEffect = z.strictObject({
  tag: z.literal("call"),
  val: serviceCall,
});

const fsEffect = z.strictObject({
  tag: z.literal("fs"),
  val: file,
});

const appEffects = z.array(z.union([writeEffect, exitEffect, callEffect, fsEffect]));

async function perform({ fs }: ProgramContext, { op, path, value }: z.infer<typeof file>) {
  switch (op) {
    case "read": {
      return {
        tag: "bytes",
        val: await fs.read(path),
      };
    }

    case "write": {
      await fs.write(path, value ?? new Uint8Array());

      return { tag: "none" };
    }

    case "list": {
      return {
        tag: "entries",
        val: await fs.list(path),
      };
    }

    case "stat": {
      const info = await fs.stat(path);

      return {
        tag: "info",
        val: info === missing ? undefined : info,
      };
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

async function service(context: ProgramContext, request: z.infer<typeof serviceCall>) {
  const parameters: unknown = JSON.parse(request.args);
  const result = await call(context, request.interface, request.method, parameters);

  return {
    tag: "json",
    val: result === undefined ? "null" : JSON.stringify(result),
  };
}

function connect(context: ProgramContext, create: () => unknown) {
  const app = instance.parse(create());

  async function answer(id: number, work: () => Promise<unknown>) {
    try {
      step({
        tag: "result",
        val: {
          id,
          outcome: {
            tag: "value",
            val: await work(),
          },
        },
      });
    } catch (error) {
      step({
        tag: "result",
        val: {
          id,
          outcome: {
            tag: "error",
            val: messageOf(error),
          },
        },
      });
    }
  }

  function handle(effect: z.infer<typeof appEffects>[number]) {
    switch (effect.tag) {
      case "write": {
        context.stdout.write(effect.val);

        return;
      }

      case "exit": {
        context.exit(effect.val);

        return;
      }

      case "fs": {
        void answer(effect.val.id, async () => perform(context, effect.val));

        return;
      }

      case "call": {
        void answer(effect.val.id, async () => service(context, effect.val));
      }
    }
  }

  function step(message: unknown) {
    const effects = appEffects.parse(app.step(message));

    for (const effect of effects) {
      handle(effect);
    }
  }

  return step;
}

function appProgram(create: () => unknown): Program {
  const session: { step?: (message: unknown) => void } = {};

  return {
    start(context) {
      const step = connect(context, create);

      session.step = step;

      context.stdin.onData((data) => {
        step({
          tag: "stdin",
          val: data,
        });
      });

      context.stdin.onResize((columns, rows) => {
        step({
          tag: "resize",
          val: {
            columns,
            rows,
          },
        });
      });

      context.stdin.onInterrupt(() => {
        step({ tag: "stop" });
      });

      context.ready();

      step({
        tag: "init",
        val: {
          args: [...context.args],
          cwd: context.cwd,
        },
      });
    },
    stop() {
      session.step?.({ tag: "stop" });
    },
  };
}

export function start(port: MessagePort, services: MessagePort, target: unknown) {
  services.close();

  const { Instance } = appModule.parse(target).app;

  serveProgram(
    port,
    appProgram(() => Instance.create()),
  );
}
