import { createCommand, status } from "../lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "top",
    usage: "top",
    description: "Inspect processes and available memory data",
  },
  status,
);
