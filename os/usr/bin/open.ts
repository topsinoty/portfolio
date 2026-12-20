import { createCommand, action } from "../lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "open",
    usage: "open path",
    description: "Open a file in the editor",
    count: [1, 1],
    sources: ["files"],
  },
  action,
);
