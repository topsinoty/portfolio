import { createCommand, action } from "~/lib/command";

export const { spec, run } = createCommand(
  {
    grants: { uses: ["session@1"] },
    name: "open",
    usage: "open command [arguments]",
    description: "Run a command in a window of its own",
    count: [1, 64],
    literal: true,
  },
  action,
);
