import { response } from "~/usr/lib/command/schema";
import { invoke } from "~/usr/lib/program";
import type { Invocation } from "~/usr/lib/command/types";

function actionArguments(input: Invocation) {
  const { name, parameters, flags, path } = input;

  if (name === "open" || (name === "check" && parameters.length > 0)) {
    return [path()];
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
