import * as z from "zod/mini";
import { messageOf } from "~/usr/lib/runtime/core";
import { invoke, serveProgram, type Program, type ProgramContext } from "~/usr/lib/program";

const callable = z.custom<(value: unknown) => unknown>((value) => typeof value === "function");

const appModule = z.object({ create: callable });
const appInstance = z.object({ step: callable });

const call = z.strictObject({
  id: z.int(),
  interface: z.string(),
  method: z.string(),
  args: z.unknown(),
});

const write = z.strictObject({ text: z.string() });
const exit = z.strictObject({ code: z.int() });

const appEffects = z.array(
  z.union([z.strictObject({ write }), z.strictObject({ exit }), z.strictObject({ call })]),
);

function connect(context: ProgramContext, create: (config: unknown) => unknown) {
  const app = appInstance.parse(create({}));

  async function answer(request: z.infer<typeof call>) {
    const { id } = request;

    try {
      step({
        result: {
          id,
          value: await invoke(context, request.interface, request.method, request.args),
        },
      });
    } catch (error) {
      step({
        result: {
          id,
          error: messageOf(error),
        },
      });
    }
  }

  function handle(effect: z.infer<typeof appEffects>[number]) {
    if ("write" in effect) {
      context.stdout.write(effect.write.text);

      return;
    }

    if ("exit" in effect) {
      context.exit(effect.exit.code);

      return;
    }

    void answer(effect.call);
  }

  function step(message: unknown) {
    const effects = appEffects.parse(app.step(message));

    for (const effect of effects) {
      handle(effect);
    }
  }

  return step;
}

function appProgram(create: (config: unknown) => unknown): Program {
  const session: { step?: (message: unknown) => void } = {};

  return {
    start(context) {
      const step = connect(context, create);

      session.step = step;

      context.stdin.onData((data) => {
        step({ stdin: { data } });
      });

      context.stdin.onResize((columns, rows) => {
        step({
          resize: {
            columns,
            rows,
          },
        });
      });

      context.stdin.onInterrupt(() => {
        step("stop");
      });

      context.ready();

      step({
        init: {
          args: [...context.args],
          cwd: context.cwd,
        },
      });
    },
    stop() {
      session.step?.("stop");
    },
  };
}

export function start(port: MessagePort, services: MessagePort, target: unknown) {
  services.close();

  serveProgram(port, appProgram(appModule.parse(target).create));
}
