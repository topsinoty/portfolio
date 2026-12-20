import type { TtyDisplay, Tty } from "./types.ts";
import { listeners } from "../../core/src/index.ts";
import type { Output } from "../../kernel/src/index.ts";

export function createTty(display: TtyDisplay): Tty {
  const data = listeners<[string]>();
  const resized = listeners<[number, number]>();
  const interrupts = listeners<[]>();
  const pending: Array<string> = [];
  let isClosed = false;

  const output: Output = {
    write(text) {
      if (!isClosed) {
        display.write(text);
      }
    },
  };

  return {
    attach: () => ({
      stdin: {
        onData(consume) {
          const cancel = data.add(consume);

          for (const item of pending.splice(0)) {
            consume(item);
          }

          return cancel;
        },
        onResize: (listener) => resized.add(listener),
        onInterrupt: (listener) => interrupts.add(listener),
      },
      stdout: output,
      stderr: output,
    }),
    input(value) {
      if (isClosed) {
        return;
      }

      if (data.hasListeners()) {
        data.emit(value);
      } else {
        pending.push(value);
      }
    },
    resize(columns, rows) {
      display.resize(columns, rows);
      resized.emit(columns, rows);
    },
    interrupt() {
      if (!isClosed) {
        interrupts.emit();
      }
    },
    dispose() {
      isClosed = true;

      for (const item of [data, resized, interrupts]) {
        item.clear();
      }
    },
    closed: () => isClosed,
  };
}
