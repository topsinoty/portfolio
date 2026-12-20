import { createCommand, action } from "../lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "bpm",
    usage: "bpm",
    description: "Launch the tempo counter",
  },
  action,
);
