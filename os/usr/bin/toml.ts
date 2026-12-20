import { createCommand, structured } from "../lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    grants: { write: ["/"] },
    name: "toml",
    usage: "toml get|set path key [value]",
    description: "Read or update a TOML value",
    count: [3, 4],
    subcommands: {
      get: "Read a dotted key",
      set: "Set a dotted key",
    },
    sources: ["", "files:*.toml"],
  },
  structured,
);
