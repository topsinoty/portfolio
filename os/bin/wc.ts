import { createCommand, count } from "../usr/lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "wc",
    usage: "wc [-l] path",
    description: "Count lines, words and bytes",
    count: [1, 1],
    sources: ["files"],
    flags: { "-l": "Only count newlines" },
  },
  count,
);
