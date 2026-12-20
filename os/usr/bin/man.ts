import { createCommand, inspect } from "../lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "man",
    usage: "man command",
    description: "Read command help",
    count: [1, 1],
    sources: ["commands"],
  },
  inspect,
);
