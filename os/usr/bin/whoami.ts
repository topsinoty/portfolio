import { createCommand, action } from "../lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "whoami",
    usage: "whoami",
    description: "Show the signed-in account",
  },
  action,
);
