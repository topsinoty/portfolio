import { createCommand } from "../usr/lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    grants: { write: ["/"] },
    name: "rm",
    usage: "rm path",
    description: "Remove a file or empty folder from this copy",
    count: [1, 1],
    sources: ["files"],
  },
  async ({ context, path }) => {
    await context.fs.remove(path());
  },
);
