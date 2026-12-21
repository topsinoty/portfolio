import { createCommand } from "~/usr/lib/command";
import { decode } from "@packages/core";
import { runCommand } from "@packages/shell";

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
  async ({ context, parameters, flags, path }) => {
    const bytes = await context.fs.read(path());

    const result = runCommand({
      name: "head",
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
