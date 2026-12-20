import { createCommand } from "../usr/lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "echo",
    usage: "echo [text...]",
    description: "Print words",
    count: [0, 4096],
    literal: true,
  },
  ({ parameters, print }) => {
    print(parameters.join(" "));
  },
);
