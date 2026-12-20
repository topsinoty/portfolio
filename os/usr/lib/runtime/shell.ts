import * as patterns from "minimatch";
import { link } from "../../../../packages/core/src/index.ts";
import { serveProgram } from "../../../../packages/kernel/src/index.ts";
import { shellProgram } from "../../../../packages/shell/src/index.ts";
import type { Session } from "./ports.ts";

export function start(port: MessagePort, services: MessagePort) {
  const session = link<Session>(services);
  const loaded = session.call("commands");
  let commands: Awaited<typeof loaded> = [];

  const shell = shellProgram({
    patterns,
    interactive: true,
    commands: () => commands,
  });

  serveProgram(port, {
    async start(context) {
      commands = await loaded;
      await shell.start(context);
    },
    stop(reason) {
      session.close();

      return shell.stop(reason);
    },
  });
}
