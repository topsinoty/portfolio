import { link } from "~/usr/lib/runtime/core/port";
import { serveProgram, type Program } from "~/usr/lib/program";
import type { Session } from "~/usr/lib/runtime/ports";
import { shellProgram } from "~/usr/lib/runtime/sh";

export function start(port: MessagePort, services: MessagePort) {
  const session = link<Session>(services);
  let shell: Program | undefined;

  serveProgram(port, {
    async start(context) {
      const commands = await session.call("commands");

      shell = shellProgram({
        interactive: true,
        commands: () => commands,
      });

      await shell.start(context);
    },
    stop(reason) {
      session.close();

      return shell?.stop(reason);
    },
  });
}
