import { createCommand, listFiles } from "../usr/lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "tree",
    usage: "tree [-a] [path]",
    description: "List a folder and its descendants",
    count: [0, 1],
    sources: ["dirs"],
    flags: { "-a": "Include hidden files" },
  },
  listFiles,
);
