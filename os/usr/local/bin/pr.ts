import { createCommand, action } from "~/usr/lib/command";

export const { spec, run } = createCommand(
  {
    name: "pr",
    usage: "pr",
    description: "Review a proposed pull request",
  },
  action,
);
