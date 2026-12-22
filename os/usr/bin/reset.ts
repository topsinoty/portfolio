import { createCommand, action } from "~/usr/lib/command";

export const { spec, run } = createCommand(
  {
    grants: {
      write: ["/"],
      canSpawn: true,
    },
    name: "reset",
    usage: "reset",
    description: "Review and discard local changes",
  },
  action,
);
