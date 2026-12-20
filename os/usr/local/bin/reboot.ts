import { createCommand, action } from "../../lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "reboot",
    usage: "reboot",
    description: "Review and start the local installation",
  },
  action,
);
