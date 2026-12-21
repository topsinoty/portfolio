import { createCommand } from "~/usr/lib/command";

export const { spec, run } = createCommand(
  {
    name: "pwd",
    usage: "pwd",
    description: "Show the current folder",
  },
  ({ context, print }) => {
    print(context.cwd);
  },
);
