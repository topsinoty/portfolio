import { createCommand, action } from "~/usr/lib/command";

export const { spec, run } = createCommand(
  {
    name: "open",
    usage: "open command [arguments]",
    description: "Run a command in a window of its own",
    count: [1, 64],
    literal: true,
  },
  action,
);
