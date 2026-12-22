import { type Link } from "~/usr/lib/runtime/core";
import { link } from "~/usr/lib/runtime/core/port";
import { serveProgram } from "~/usr/lib/program";
import type { Session, WindowDriver } from "~/usr/lib/runtime/ports";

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
