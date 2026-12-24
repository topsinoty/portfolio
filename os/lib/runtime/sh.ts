import { messageOf } from "~/lib/runtime/core";
import type { Registration } from "~/lib/runtime/kernel";
import type { Program, ProgramContext } from "~/lib/host";
import type { Binding } from "~/lib/command";
import { shell } from "@packages/shell";
import { system, type Call } from "~/lib/system/process";

type Candidate = shell.Candidate;
type Message = shell.Message;

export type ShellHandle = Readonly<{
  execute(line: string): Promise<number>;
  complete(line: string, cursor: number): Promise<ReadonlyArray<Candidate>>;
  suggest(prefix: string): string;
  interrupt(): void;
  setBindings(bindings: ReadonlyArray<Binding>): void;
}>;

export type ShellOptions = Readonly<{
  commands(): ReadonlyArray<Binding>;
  interactive?: boolean;
  connected?(pid: number, shell: ShellHandle): void;
}>;

function bound(binding: Binding): shell.Binding {
  const { name, description, usage, path, flags, subcommands, sources = [] } = binding;

  return {
    name,
    description,
    usage,
    path,
    package: binding.package,
    ...(flags && { flags: Object.entries(flags) }),
    ...(subcommands && { subcommands: Object.entries(subcommands) }),
    sources: [...sources],
  };
}

function bindings(list: ReadonlyArray<Binding>) {
  return list.map((binding) => bound(binding));
}

function connect(context: ProgramContext, options: ShellOptions) {
  type Effect = shell.Effect;

  const instance = shell.Instance.create({
    cwd: context.cwd,
    env: Object.entries(context.env),
    args: [...context.args],
    bindings: bindings(options.commands()),
    interactive: options.interactive ?? false,
  });

  const executions: Array<PromiseWithResolvers<number>> = [];
  const completions: Array<PromiseWithResolvers<ReadonlyArray<Candidate>>> = [];

  function handle(effect: Effect) {
    switch (effect.tag) {
      case "ready": {
        context.ready();

        return;
      }

      case "call": {
        void answer(effect.val.request, effect.val.call);

        return;
      }

      case "stdout": {
        context.stdout.write(effect.val);

        return;
      }

      case "stderr": {
        context.stderr.write(effect.val);

        return;
      }

      case "exit": {
        context.exit(effect.val);

        return;
      }

      case "executed": {
        executions.shift()?.resolve(effect.val);

        return;
      }

      case "completed": {
        completions.shift()?.resolve(effect.val);

        return;
      }

      case "suggested": {
        return;
      }
    }
  }

  function step(message: Message): Array<Effect> {
    const effects = instance.step(message);

    for (const effect of effects) {
      handle(effect);
    }

    return effects;
  }

  async function outcome(request: number, call: Call): Promise<Message> {
    try {
      return {
        tag: "replied",
        val: {
          request,
          reply: await system(context, call),
        },
      };
    } catch (error) {
      return {
        tag: "failed",
        val: {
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
    execute: async (line) =>
      ask(executions, {
        tag: "execute",
        val: line,
      }),
    complete: async (line, cursor) =>
      ask(completions, {
        tag: "complete",
        val: {
          line,
          cursor,
        },
      }),
    suggest(prefix) {
      const suggested = step({
        tag: "suggest",
        val: prefix,
      }).find((effect) => effect.tag === "suggested");

      return suggested?.val ?? "";
    },
    interrupt() {
      step({ tag: "interrupt" });
    },
    setBindings(list) {
      step({
        tag: "bind",
        val: bindings(list),
      });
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

      context.stdin.onData((data) =>
        step({
          tag: "data",
          val: data,
        }),
      );

      context.stdin.onInterrupt(() => step({ tag: "interrupt" }));

      context.stdin.onResize((columns, rows) =>
        step({
          tag: "resize",
          val: {
            columns,
            rows,
          },
        }),
      );

      step({ tag: "start" });
    },
    stop() {
      session.step?.({ tag: "interrupt" });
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
    uses: ["workspace@1"],
  };
}
