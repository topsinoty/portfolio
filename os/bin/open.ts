import { createCommand } from "~/lib/command";
import { invoke } from "~/lib/program";

export const { spec, run } = createCommand(
  {
    grants: { uses: ["window@1"] },
    name: "open",
    description: "Run a command in a window of its own",
    parameters: ["command"],
    args: true,
    literal: true,
  },
  async ({ context, parameters }) => {
    const [program = "", ...rest] = parameters;

    await invoke(context, "window@1", "open", {
      program,
      args: rest,
    });

    return 0;
  },
);
