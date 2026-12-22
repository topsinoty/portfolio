import { createCommand } from "~/usr/lib/command";

export const { spec, run } = createCommand(
  {
    grants: { canSpawn: true },
    name: "pick",
    usage: "pick [folder...]",
    description: "Choose a file and print its path",
    count: [0, 8],
    sources: ["dirs"],
  },
  async ({ context, parameters }) => {
    const ticket = await context.sys.spawn(
      "picker",
      parameters.length > 0 ? parameters : [context.cwd],
    );

    const exit = await context.sys.wait(ticket.pid);

    return exit.code;
  },
);
