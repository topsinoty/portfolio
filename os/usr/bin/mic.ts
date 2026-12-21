import { createCommand, action } from "~/usr/lib/command";

export const { spec, run } = createCommand(
  {
    name: "mic",
    usage: "mic",
    description: "Launch the microphone monitor",
  },
  action,
);
