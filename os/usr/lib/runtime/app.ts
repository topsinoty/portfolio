import { messageOf } from "~/usr/lib/runtime/core";
import { appEffects, appInstance, appModule } from "~/usr/lib/runtime/schema";
import { invoke, serveProgram, type Program, type ProgramContext } from "~/usr/lib/program";

function appProgram(create: (config: object) => unknown): Program {
  const session: { step?: (message: unknown) => void } = {};

  function connect(context: ProgramContext) {
    type Effect = ReturnType<typeof appEffects.parse>[number];
    type Call = Extract<Effect, { call: unknown }>["call"];

    const app = appInstance.parse(create({}));

    function step(message: unknown) {
      const effects = appEffects.parse(app.step(message));

      for (const effect of effects) {
        handle(effect);
      }
    }

    async function settle({ interface: name, method, args }: Call) {
      try {
        return await invoke(context, name, method, args);
      } catch (error) {
        return { error: messageOf(error) };
      }
    }

    async function answer(request: Call) {
      const value = await settle(request);
      const { id } = request;

      step({
        result: {
          id,
          value,
        },
      });
    }

    function handle(effect: Effect) {
      if ("write" in effect) {
        context.stdout.write(effect.write.text);
      } else if ("exit" in effect) {
        context.exit(effect.exit.code);
      } else {
        void answer(effect.call);
      }
    }

    return step;
  }

  return {
    start(context) {
      const step = connect(context);

      session.step = step;

      context.stdin.onData((data) => {
        step({ stdin: { data } });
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
