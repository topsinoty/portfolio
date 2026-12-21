import { createCommand, structured } from "~/usr/lib/command";

export const { spec, run } = createCommand(
  {
    grants: { write: ["/"] },
    name: "json",
    usage: "json get|set path key [value]",
    description: "Read or update a JSON value",
    count: [3, 4],
    subcommands: {
      get: "Read a dotted key",
      set: "Set a dotted key",
    },
    sources: ["", "files:*.json", "json-paths"],
  },
  structured,
);
