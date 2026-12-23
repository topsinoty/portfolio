import * as z from "zod/mini";
import { encode, messageOf } from "~/lib/runtime/core";
import { missing } from "~/lib/runtime/filesystem/missing";
import { call, serveProgram, type Program, type ProgramContext } from "~/lib/program";

const callable = z.custom<(value: unknown) => unknown>((value) => typeof value === "function");

const appModule = z.object({ create: callable });
const appInstance = z.object({ step: callable });

const serviceCall = z.strictObject({
  id: z.int(),
  interface: z.string(),
  method: z.string(),
  args: z.unknown(),
});

const bytes = z.union([z.string(), z.instanceof(Uint8Array)]);

const file = z.strictObject({
  id: z.int(),
  op: z.enum(["read", "write", "list", "stat", "mkdir", "remove"]),
  path: z.string(),
  value: z.optional(bytes),
});

const write = z.strictObject({ text: z.string() });
const exit = z.strictObject({ code: z.int() });

const appEffects = z.array(
  z.union([
    z.strictObject({ write }),
    z.strictObject({ exit }),
    z.strictObject({ call: serviceCall }),
    z.strictObject({ fs: file }),
  ]),
);

async function perform({ fs }: ProgramContext, { op, path, value = "" }: z.infer<typeof file>) {
  switch (op) {
    case "read": {
      return fs.read(path);
    }

    case "write": {
      return fs.write(path, typeof value === "string" ? encode(value) : value);
    }

    case "list": {
      return fs.list(path);
    }

    case "stat": {
      const info = await fs.stat(path);

      return info === missing ? undefined : info;
    }

    case "mkdir": {
      return fs.mkdir(path);
    }

    case "remove": {
      return fs.remove(path);
    }
  }
}

function connect(context: ProgramContext, create: (config: unknown) => unknown) {
  const app = appInstance.parse(create({}));

  async function answer(id: number, work: () => Promise<unknown>) {
    try {
      step({
        result: {
          id,
          value: await work(),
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

    if ("fs" in effect) {
      void answer(effect.fs.id, async () => perform(context, effect.fs));

      return;
    }

    const request = effect.call;

    void answer(request.id, async () =>
      call(context, request.interface, request.method, request.args),
    );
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
