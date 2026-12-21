import { createCommand, action } from "~/usr/lib/command";

export const { spec, run } = createCommand(
  {
    name: "bpm",
    usage: "bpm",
    description: "Launch the tempo counter",
  },
  action,
);
