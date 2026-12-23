import { createCommand, response } from "~/lib/command";
import { call } from "~/lib/program";

export const { spec, run } = createCommand(
  {
    grants: { uses: ["session@1"] },
    name: "reset",
    description: "Review and discard local changes",
  },
  async ({ context }) => {
    const { code, output, error } = response.parse(await call(context, "session@1", "reset"));

    if (output) {
      context.stdout.write(`${output}\n`);
    }

    if (error) {
      context.stderr.write(`${error}\n`);
    }

    return code;
  },
);
