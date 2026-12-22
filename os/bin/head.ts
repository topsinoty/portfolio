import { createCommand, head } from "~/usr/lib/command";

export const { spec, run } = createCommand(
  {
    name: "head",
    usage: "head [-n N] path",
    description: "Print the first lines",
    count: [1, 1],
    sources: ["files"],
    flags: { "-n": "Number of lines" },
    values: ["-n"],
  },
  head,
);
