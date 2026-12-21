import { createCommand, action } from "~/usr/lib/command";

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
