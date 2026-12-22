import type { TerminalSink, TerminalEvents, TerminalOutput } from "~/usr/lib/runtime/types";
import { link } from "~/usr/lib/runtime/core/port";
import { listeners } from "~/usr/lib/runtime/core";
import type { Streams } from "~/usr/lib/runtime/kernel";

function terminal() {
  const input = listeners<[string]>();
  const size = listeners<[number, number]>();
  const interrupt = listeners<[]>();
  const pending: Array<string> = [];

  const events: TerminalEvents = {
    data(text) {
      if (input.hasListeners()) {
        input.emit(text);
      } else {
        pending.push(text);
      }
    },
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
      onData(consume) {
        const cancel = input.add(consume);

        for (const text of pending.splice(0)) {
          consume(text);
        }

        return cancel;
      },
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

export function connections(sink: TerminalSink, windowOf: (pid: number) => string | undefined) {
  return {
    streams(pid: number) {
      const session = terminal();

      sink(pid, windowOf(pid), session.connect());

      return session.streams;
    },
  };
}
