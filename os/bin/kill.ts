import { createCommand, integer } from "../usr/lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "kill",
    usage: "kill pid",
    description: "Stop a process",
    count: [1, 1],
    sources: ["pids"],
  },
  async ({ context, argument }) => {
    await context.sys.kill(integer(argument(0), 1));
  },
);
