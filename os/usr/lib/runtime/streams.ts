import type { TerminalControl, TerminalEvents, TerminalOutput } from "~/usr/lib/runtime/types";
import { link } from "~/usr/lib/runtime/core/port";
import { listeners } from "~/usr/lib/runtime/core";
import type { Streams } from "~/usr/lib/runtime/kernel";

function terminal() {
  const input = listeners<[string]>();
  const size = listeners<[number, number]>();
  const interrupt = listeners<[]>();

  const events: TerminalEvents = {
    data: input.emit,
    resize: size.emit,
    interrupt: interrupt.emit,
  };

  let output: TerminalOutput | undefined;

  const stream = {
    write(text: string) {
      output?.write(text);
    },
  };

  const streams: Streams = {
    stdin: {
      onData: input.add,
      onResize: size.add,
      onInterrupt: interrupt.add,
    },
    stdout: stream,
    stderr: stream,
  };

  function connect() {
    const { port1, port2 } = new MessageChannel();
    const channel = link<TerminalOutput>(port1);

    channel.expose(events);

    output = {
      write(text) {
        channel.send("write", text);
      },
    };

    return port2;
  }

  return {
    streams,
    connect,
  };
}

export function connections() {
  const sessions = new Map<number, ReturnType<typeof terminal>>();
  let driver: TerminalControl | undefined;

  return {
    attach(next: TerminalControl) {
      driver = next;

      for (const [pid, session] of sessions) {
        next.attach(pid, session.connect());
      }
    },
    streams(pid: number, signal: AbortSignal) {
      const session = terminal();

      sessions.set(pid, session);
      driver?.attach(pid, session.connect());

      signal.addEventListener(
        "abort",
        () => {
          sessions.delete(pid);
          driver?.detach(pid);
        },
        { once: true },
      );

      return session.streams;
    },
  };
}
