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
    const result = runCommand({
      name: "echo",
      arguments: [...parameters],
      cwd: context.cwd,
      flags: {},
      files: [],
    });

    context.stdout.write(result.stdout);

    return result.code;
  },
);
