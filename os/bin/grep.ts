import { createCommand, grep } from "../usr/lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "grep",
    usage: "grep [-c] [-l] [-i] text [path...]",
    description: "Find literal text",
    count: [1, 4096],
    sources: ["", "files"],
    flags: {
      "-c": "Count matching lines",
      "-l": "List matching filenames",
      "-i": "Ignore case",
    },
  },
  grep,
);
