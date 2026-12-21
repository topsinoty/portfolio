import { createCommand, status } from "~/usr/lib/command";

export const { spec, run } = createCommand(
  {
    name: "top",
    usage: "top",
    description: "Inspect processes and available memory data",
  },
  status,
);
