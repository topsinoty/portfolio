import { createCommand, status } from "../usr/lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "ps",
    usage: "ps",
    description: "List processes",
  },
  status,
);
