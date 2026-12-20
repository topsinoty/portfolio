import { createCommand, action } from "../lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "wm",
    usage: "wm reload",
    description: "Apply window settings",
    count: [1, 1],
    subcommands: { reload: "Reload wm.toml" },
  },
  action,
);
