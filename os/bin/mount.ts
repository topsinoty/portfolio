import { createCommand, status } from "~/usr/lib/command";

export const { spec, run } = createCommand(
  {
    name: "mount",
    usage: "mount",
    description: "List mounted stores",
  },
  status,
);
