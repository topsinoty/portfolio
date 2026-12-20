import { createCommand, hash } from "../lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "hash",
    usage: "hash path",
    description: "Calculate SHA-256",
    count: [1, 1],
    sources: ["files"],
  },
  hash,
);
