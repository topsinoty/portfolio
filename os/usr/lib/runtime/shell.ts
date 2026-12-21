import * as patterns from "minimatch";
import { parse } from "smol-toml";
import { link } from "@packages/core";
import { serveProgram, type Program } from "@packages/kernel";
import { createPrompt } from "@packages/prompt";
import { shellProgram } from "@packages/shell";
import type { Session } from "~/usr/lib/runtime/ports";

export function start(port: MessagePort, services: MessagePort) {
  const session = link<Session>(services);
  const prompt = createPrompt(parse);
  let shell: Program | undefined;

  serveProgram(port, {
    async start(context) {
      const commands = await session.call("commands");

      shell = shellProgram({
        patterns,
        interactive: true,
        commands: () => commands,
        prompt(state, sources) {
          prompt.configure(sources, (message) => {
            context.stderr.write(`${message}\n`);
          });

          return Promise.resolve(prompt.render(state));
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
