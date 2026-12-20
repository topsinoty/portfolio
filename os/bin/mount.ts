import { createCommand, status } from "../usr/lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "mount",
    usage: "mount",
    description: "List mounted stores",
  },
  status,
);
