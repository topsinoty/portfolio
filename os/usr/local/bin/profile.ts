import { createCommand, action } from "../../lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "profile",
    usage: "profile [name]",
    description: "Read or set the default build profile",
    count: [0, 1],
    sources: ["profiles"],
  },
  action,
);
