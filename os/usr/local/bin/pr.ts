import { createCommand, action } from "../../lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "pr",
    usage: "pr",
    description: "Review a proposed pull request",
  },
  action,
);
