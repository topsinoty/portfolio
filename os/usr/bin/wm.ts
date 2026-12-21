import { createCommand, action } from "~/usr/lib/command";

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
