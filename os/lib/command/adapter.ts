import type { Program } from "~/lib/program";
import { describeFailure, UsageError } from "~/lib/command/errors";
import type { Command } from "~/lib/command/command";

export function commandProgram(command: Pick<Command, "spec" | "run">): Program {
  const { spec } = command;

  return {
    async start(context) {
      context.ready();

      try {
        const code = await command.run(context.args, context);

        context.exit(code);
      } catch (error) {
        context.stderr.write(
          `${describeFailure(error, {
            home: context.env["HOME"] ?? "/",
            name: spec.name,
            usage: spec.usage,
            args: context.args,
          })}\n`,
        );

        context.exit(error instanceof UsageError ? 2 : 1);
      }
    },
    stop: () => undefined,
  };
}
