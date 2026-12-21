import { createCommand, createFile } from "~/usr/lib/command";

export const { spec, run } = createCommand(
  {
    grants: { write: ["/"] },
    name: "new",
    usage: "new path",
    description: "Create an empty file",
    count: [1, 1],
    sources: ["files"],
  },
  createFile,
);
