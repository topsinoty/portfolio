import { createCommand, action } from "../lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "cam",
    usage: "cam",
    description: "Launch the camera",
  },
  action,
);
