import * as z from "zod/mini";
import { createCommand } from "~/usr/lib/command";
import { invoke } from "~/usr/lib/program";

const reloaded = z.object({ problem: z.optional(z.string()) });

export const { spec, run } = createCommand(
  {
    grants: { uses: ["window@1"] },
    name: "wm",
    usage: "wm reload",
    description: "Apply window settings",
    count: [1, 1],
    subcommands: { reload: "Reload wm.toml" },
  },
  async ({ context, print }) => {
    const { problem } = reloaded.parse(await invoke(context, "window@1", "reload"));

    if (problem !== undefined) {
      context.stderr.write(`${problem}\n`);

      return 1;
    }

    print("Window settings applied");

    return 0;
  },
);
