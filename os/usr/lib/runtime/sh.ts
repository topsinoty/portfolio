import { messageOf, type Call } from "~/usr/lib/runtime/core";
import type { Registration } from "~/usr/lib/runtime/kernel";
import type { Program, ProgramContext } from "~/usr/lib/program";
import { create, type Binding, type Candidate, type Effect, type Message } from "@packages/shell";
import { system } from "~/usr/lib/system/process";

export type ShellHandle = Readonly<{
  execute(line: string): Promise<number>;
  complete(line: string, cursor: number): Promise<ReadonlyArray<Candidate>>;
  suggest(prefix: string): string;
  interrupt(): void;
  bind(bindings: ReadonlyArray<Binding>): void;
}>;

export type ShellOptions = Readonly<{
  commands(): ReadonlyArray<Binding>;
  interactive?: boolean;
  connected?(pid: number, shell: ShellHandle): void;
}>;

function connect(context: ProgramContext, options: ShellOptions) {
  const shell = create({
    cwd: context.cwd,
    env: { ...context.env },
    args: [...context.args],
    bindings: [...options.commands()],
    interactive: options.interactive ?? false,
  });

  const executions: Array<PromiseWithResolvers<number>> = [];
  const completions: Array<PromiseWithResolvers<ReadonlyArray<Candidate>>> = [];

  function handle(effect: Effect) {
    if (effect === "ready") {
      context.ready();

      return;
    }

    if ("call" in effect) {
      void answer(effect.call.request, effect.call.call);

      return;
    }

    if ("stdout" in effect) {
      context.stdout.write(effect.stdout.text);

      return;
    }

    if ("stderr" in effect) {
      context.stderr.write(effect.stderr.text);

      return;
    }

    if ("exit" in effect) {
      context.exit(effect.exit.code);

      return;
    }

    if ("executed" in effect) {
      executions.shift()?.resolve(effect.executed.status);

      return;
    }

    if ("completed" in effect) {
      completions.shift()?.resolve(effect.completed.candidates);
    }
  }

  function step(message: Message): Array<Effect> {
    const effects: Array<Effect> = shell.step(message);

    for (const effect of effects) {
      handle(effect);
    }

    return effects;
  }

  async function outcome(request: number, call: Call): Promise<Message> {
    try {
      return {
        replied: {
          request,
          reply: await system(context, call),
        },
      };
    } catch (error) {
      return {
        failed: {
          request,
          error: messageOf(error),
        },
      };
    }
  }

  async function answer(request: number, call: Call) {
    step(await outcome(request, call));
  }

  function ask<T>(queue: Array<PromiseWithResolvers<T>>, message: Message): Promise<T> {
    const pending = Promise.withResolvers<T>();

    queue.push(pending);

    try {
      step(message);
    } catch (error) {
      queue.pop();
      pending.reject(error);
    }

    return pending.promise;
  }

  const handleShell: ShellHandle = {
    execute: async (line) => ask(executions, { execute: { line } }),
    complete: async (line, cursor) =>
      ask(completions, {
        complete: {
          line,
          cursor,
        },
      }),
    suggest(prefix) {
      const effects = step({ suggest: { prefix } });

      for (const effect of effects) {
        if (typeof effect === "object" && "suggested" in effect) {
          return effect.suggested.line;
        }
      }

      return "";
    },
    interrupt() {
      step("interrupt");
    },
    bind(bindings) {
      step({ bind: { bindings: [...bindings] } });
    },
  };

  return {
    step,
    handle: handleShell,
  };
}

export function shellProgram(options: ShellOptions): Program {
  const session: { step?: (message: Message) => unknown } = {};

  return {
    start(context) {
      const { step, handle } = connect(context, options);

      session.step = step;
      options.connected?.(context.pid, handle);
      context.stdin.onData((data) => step({ data: { data } }));
      context.stdin.onInterrupt(() => step("interrupt"));

      context.stdin.onResize((columns, rows) =>
        step({
          resize: {
            columns,
            rows,
          },
        }),
      );

      step("start");
    },
    stop() {
      session.step?.("interrupt");
    },
  };
}

export function shellDefinition(version: string): Registration {
  return {
    version,
    name: "sh",
    package: "shell",
    kind: "session",
    system: true,
    canSpawn: true,
    canChdir: true,
    read: ["/"],
    write: ["~/.history"],
    uses: ["desktop@1", "workspace@1"],
  };
}

export function shellRegistration(options: ShellOptions): Registration {
  return {
    ...shellDefinition("local"),
    create: () => shellProgram(options),
  };
}
