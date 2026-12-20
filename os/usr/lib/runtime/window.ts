import { link, type Link } from "../../../../packages/core/src/index.ts";
import { serveProgram } from "../../../../packages/kernel/src/index.ts";
import type { Session, WindowDriver } from "./ports.ts";

export function start(port: MessagePort, services: MessagePort) {
  const system = link<Session>(services);
  let page: Link<WindowDriver> | undefined;

  serveProgram(port, {
    async start(context) {
      page = link<WindowDriver>(await system.call("driver"));
      await page.call("open", context.pid, context.args);
      context.ready();
    },
    stop() {
      page?.close();
      system.close();
    },
  });
}
