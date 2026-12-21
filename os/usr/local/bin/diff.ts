import { createCommand, action } from "~/usr/lib/command";

export const { spec, run } = createCommand(
  {
    name: "diff",
    usage: "diff",
    description: "Show saved changes",
  },
  action,
);
