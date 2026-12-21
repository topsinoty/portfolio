import { createCommand } from "~/usr/lib/command";
import { decode } from "@packages/core";
import { runCommand } from "@packages/shell";

export const { spec, run } = createCommand(
  {
    name: "cat",
    usage: "cat path...",
    description: "Print file contents",
    count: [1, 4096],
    sources: ["files"],
  },
  async ({ context, parameters, path }) => {
    const files = await Promise.all(
      parameters.map(async (_, index) => {
        const bytes = await context.fs.read(path(index));

        return {
          text: decode(bytes),
          size: bytes.byteLength,
        };
      }),
    );

    const result = runCommand({
      name: "cat",
      arguments: [...parameters],
      cwd: context.cwd,
      flags: {},
      files,
    });

    context.stdout.write(result.stdout);

    return result.code;
  },
);
