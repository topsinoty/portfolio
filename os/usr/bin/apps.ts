import { createCommand, action } from "~/usr/lib/command";

export const { spec, run } = createCommand(
  {
    name: "apps",
    usage: "apps",
    description: "List installed apps",
  },
  action,
);
