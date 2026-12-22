import { link } from "~/lib/runtime/core/port";
import { serveProgram, type Program } from "~/lib/program";
import type { Session } from "~/lib/runtime/ports";
import { shellProgram, type ShellHandle } from "~/lib/runtime/sh";

export function start(port: MessagePort, services: MessagePort) {
  const session = link<Session>(services);
  let shell: Program | undefined;

  serveProgram(port, {
    async start(context) {
      const commands = await session.call("commands");

      shell = shellProgram({
        interactive: true,
        commands: () => commands,
        connected(_pid, handle) {
          session.expose<Pick<ShellHandle, "bind">>({ bind: handle.bind });
        },
      });

      await shell.start(context);
    },
    stop(reason) {
      session.close();

      return shell?.stop(reason);
    },
  });
}
