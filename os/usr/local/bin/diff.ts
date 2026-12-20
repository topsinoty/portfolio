import { createCommand, action } from "../../lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "diff",
    usage: "diff",
    description: "Show saved changes",
  },
  action,
);
