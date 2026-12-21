import { createCommand } from "~/usr/lib/command";
import { decode } from "@packages/core";
import { runCommand } from "@packages/shell";

export const { spec, run } = createCommand(
  {
    name: "wc",
    usage: "wc [-l] path",
    description: "Count lines, words and bytes",
    count: [1, 1],
    sources: ["files"],
    flags: { "-l": "Only count newlines" },
  },
  async ({ context, parameters, flags, path }) => {
    const bytes = await context.fs.read(path());

    const result = runCommand({
      name: "wc",
      arguments: [...parameters],
      cwd: context.cwd,
      flags: Object.fromEntries(flags),
      files: [
        {
          text: decode(bytes),
          size: bytes.byteLength,
        },
      ],
    });

    context.stdout.write(result.stdout);

    return result.code;
  },
);
