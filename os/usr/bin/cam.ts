import { createCommand, action } from "~/usr/lib/command";

export const { spec, run } = createCommand(
  {
    name: "cam",
    usage: "cam",
    description: "Launch the camera",
  },
  action,
);
