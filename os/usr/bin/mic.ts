import { createCommand, action } from "../lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "mic",
    usage: "mic",
    description: "Launch the microphone monitor",
  },
  action,
);
