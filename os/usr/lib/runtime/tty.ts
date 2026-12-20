import { link, type Link } from "../../../../packages/core/src/index.ts";
import { serveProgram } from "../../../../packages/kernel/src/index.ts";
import { serveTty, type Tty } from "../../../../packages/tty/src/index.ts";
import type { Session, TerminalDriver } from "./ports.ts";
import type { TerminalControl, TerminalEvents, TerminalOutput } from "./streams.ts";

export function start(port: MessagePort, services: MessagePort) {
  const system = link<Session>(services);
  const attached = new Map<number, Readonly<{ tty: Tty; process: Link<TerminalEvents> }>>();
  const { promise: driver, resolve } = Promise.withResolvers<Link<TerminalDriver>>();

  async function attach(pid: number, streams: MessagePort) {
    const { port1, port2 } = new MessageChannel();
    const tty = serveTty(port1);
    const process = link<TerminalEvents>(streams);
    const { stdin, stdout } = tty.attach();

    process.expose<TerminalOutput>({
      write(text) {
        stdout.write(text);
      },
    });

    stdin.onData((text) => {
      process.send("data", text);
    });

    stdin.onResize((columns, rows) => {
      process.send("resize", columns, rows);
    });

    stdin.onInterrupt(() => {
      process.send("interrupt");
    });

    attached.set(pid, {
      tty,
      process,
    });

    const page = await driver;

    page.send("open", pid, port2);
  }

  function detach(pid: number) {
    const item = attached.get(pid);

    attached.delete(pid);
    item?.tty.dispose();
    item?.process.close();
  }

  system.expose<TerminalControl>({
    attach(pid, streams) {
      void attach(pid, streams);
    },
    detach,
  });

  serveProgram(port, {
    async start(context) {
      resolve(link<TerminalDriver>(await system.call("driver")));
      context.ready();
    },
    async stop() {
      for (const pid of attached.keys()) {
        detach(pid);
      }

      const page = await driver;

      page.close();
      system.close();
    },
  });
}
