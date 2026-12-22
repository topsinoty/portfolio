import { createCommand } from "~/usr/lib/command";
import { runCommand } from "@packages/shell";

export const { spec, run } = createCommand(
  {
    name: "echo",
    usage: "echo [text...]",
    description: "Print words",
    count: [0, 4096],
    literal: true,
  },
  ({ parameters, context }) => {
    const result = runCommand("echo", { parameters: [...parameters] }, context.cwd);

    context.stdout.write(result.stdout);

    return result.code;
  },
);
