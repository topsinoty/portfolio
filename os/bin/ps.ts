import { createCommand, status } from "~/usr/lib/command";

export const { spec, run } = createCommand(
  {
    name: "ps",
    usage: "ps",
    description: "List processes",
  },
  status,
);
