import { createCommand, action } from "../lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "apps",
    usage: "apps",
    description: "List installed apps",
  },
  action,
);
