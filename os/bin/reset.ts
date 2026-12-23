import { createCommand, response } from "~/lib/command";
import { invoke } from "~/lib/program";

export const { spec, run } = createCommand(
  {
    grants: {
      write: ["/"],
      canSpawn: true,
      uses: ["session@1"],
    },
    name: "reset",
    usage: "reset",
    description: "Review and discard local changes",
  },
  async ({ context, print }) => {
    const { code, output, error } = response.parse(await invoke(context, "session@1", "reset"));

    if (output) {
      print(output);
    }

    if (error) {
      context.stderr.write(`${error}\n`);
    }

    return code;
  },
);
