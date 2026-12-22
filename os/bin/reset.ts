import { createCommand, action } from "~/lib/command";

export const { spec, run } = createCommand(
  {
    grants: {
      write: ["/"],
      canSpawn: true,
      uses: ["session@1"],
    },
    name: "reset",
    usage: "reset",
    description: "Review and discard local changes",
  },
  action,
);
