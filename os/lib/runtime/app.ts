import * as z from "zod/mini";
import { messageOf } from "~/lib/runtime/core";
import { link } from "~/lib/runtime/core/port";
import { serveProgram, type Program, type ProgramContext } from "~/lib/host";
import { fileRequest, perform, service, serviceCall } from "~/lib/runtime/requests";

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

const writeEffect = z.strictObject({ tag: z.literal("write"), val: z.string() });

const exitEffect = z.strictObject({ tag: z.literal("exit"), val: z.int() });

const callEffect = z.strictObject({ tag: z.literal("call"), val: serviceCall });

const fsEffect = z.strictObject({ tag: z.literal("fs"), val: fileRequest });

const repliedValue = z.union([
  z.strictObject({ tag: z.literal("none") }),
  z.strictObject({ tag: z.literal("json"), val: z.string() }),
]);

const replied = z.union([
  z.strictObject({ tag: z.literal("error"), val: z.string() }),
  z.strictObject({ tag: z.literal("value"), val: repliedValue }),
]);

const replyEffect = z.strictObject({
  tag: z.literal("reply"),
  val: z.strictObject({ id: z.int(), outcome: replied }),
});

const appEffects = z.array(z.union([writeEffect, exitEffect, callEffect, fsEffect, replyEffect]));

type Bindings = () => Promise<unknown>;

function connect(context: ProgramContext, create: () => unknown, bindings: Bindings) {
  const app = instance.parse(create());

  async function answer(id: number, work: () => Promise<unknown>) {
    try {
      step({ tag: "result", val: { id, outcome: { tag: "value", val: await work() } } });
    } catch (error) {
      step({ tag: "result", val: { id, outcome: { tag: "error", val: messageOf(error) } } });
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
        void answer(effect.val.id, async () => service(context, effect.val, bindings));

        return;
      }

      case "reply": {
        context.reply(effect.val);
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

function appProgram(create: () => unknown, bindings: Bindings): Program {
  const session: { step?: (message: unknown) => void } = {};

  return {
    start(context) {
      const step = connect(context, create, bindings);

      session.step = step;

      context.stdin.onData((data) => {
        step({ tag: "stdin", val: data });
      });

      context.stdin.onResize((columns, rows) => {
        step({ tag: "resize", val: { columns, rows } });
      });

      context.stdin.onInterrupt(() => {
        step({ tag: "stop" });
      });

      context.onMessage(step);

      context.ready();

      step(
        context.serve
          ? { tag: "serve", val: context.serve }
          : {
              tag: "init",
              val: { args: [...context.args], cwd: context.cwd, env: Object.entries(context.env) },
            },
      );
    },
    stop() {
      session.step?.({ tag: "stop" });
    },
  };
}

export function start(port: MessagePort, services: MessagePort, target: unknown) {
  const session = link<{ commands(): unknown }>(services);
  const { Instance } = appModule.parse(target).app;

  serveProgram(
    port,
    appProgram(
      () => Instance.create(),
      async () => session.remote.commands(),
    ),
  );
}
