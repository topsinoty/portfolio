import { createCommand } from "../usr/lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "cat",
    usage: "cat path...",
    description: "Print file contents",
    count: [1, 4096],
    sources: ["files"],
  },
  async ({ context, parameters, text }) => {
    const files = await Promise.all(parameters.map(async (_, index) => text(index)));

    context.stdout.write(files.join(""));
  },
);
