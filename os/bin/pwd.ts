import { createCommand } from "~/usr/lib/command";
import { runCommand } from "@packages/shell";

export const { spec, run } = createCommand(
  {
    name: "pwd",
    usage: "pwd",
    description: "Show the current folder",
  },
  ({ context }) => {
    const result = runCommand({
      name: "pwd",
      arguments: [],
      cwd: context.cwd,
      flags: {},
      files: [],
    });

    context.stdout.write(result.stdout);

    return result.code;
  },
);
