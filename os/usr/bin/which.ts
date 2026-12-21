import { createCommand, inspect } from "~/usr/lib/command";

export const { spec, run } = createCommand(
  {
    name: "which",
    usage: "which command",
    description: "Locate a command",
    count: [1, 1],
    sources: ["commands"],
  },
  inspect,
);
