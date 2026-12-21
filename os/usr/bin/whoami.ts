import { createCommand, action } from "~/usr/lib/command";

export const { spec, run } = createCommand(
  {
    name: "whoami",
    usage: "whoami",
    description: "Show the signed-in account",
  },
  action,
);
