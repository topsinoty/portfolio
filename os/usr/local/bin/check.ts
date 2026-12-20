import { createCommand, action } from "../../lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "check",
    usage: "check [path]",
    description: "Validate the site",
    count: [0, 1],
    sources: ["files"],
  },
  action,
);
