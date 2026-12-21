import { createCommand, action } from "~/usr/lib/command";

export const { spec, run } = createCommand(
  {
    name: "reboot",
    usage: "reboot",
    description: "Review and start the local installation",
  },
  action,
);
