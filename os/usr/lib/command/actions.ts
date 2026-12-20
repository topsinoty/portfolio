import * as z from "zod/mini";
import { invoke } from "../../../../packages/kernel/src/index.ts";
import { UsageError } from "../../../../packages/shell/src/index.ts";
import type { Invocation } from "./arguments.ts";

const response = z.strictObject({
  code: z.int(),
  output: z.optional(z.string()),
  error: z.optional(z.string()),
});

function actionArguments(input: Invocation) {
  const { name, parameters, flags, path } = input;

  if (name === "open" || (name === "check" && parameters.length > 0)) {
    return [path()];
  }

  if (name === "pick" && parameters.length > 0) {
    if (!flags.has("--files")) {
      throw new UsageError("Use pick --files [folder]");
    }

    return ["--files", path()];
  }

  return [
    ...flags.entries().flatMap(([flag, value]) => (value ? [flag, value] : [flag])),
    ...parameters,
  ];
}

export async function action(input: Invocation) {
  const { context, name } = input;

  const result = response.parse(
    await invoke(context, "session@1", "execute", {
      name,
      args: actionArguments(input),
      cwd: context.cwd,
    }),
  );

  if (result.output) {
    input.print(result.output);
  }

  if (result.error) {
    context.stderr.write(`${result.error}\n`);
  }

  return result.code;
}
