import { listeners } from "../../core/src/index.ts";
import type { Input, Output } from "../../kernel/src/index.ts";
import type { Screen } from "./screen.ts";

export type Attached = Readonly<{
  stdin: Input;
  stdout: Output;
  stderr: Output;
}>;
export type TtyDisplay = Pick<Screen, "write" | "resize">;
export type Tty = Readonly<{
  attach(): Attached;
  input(data: string): void;
  resize(columns: number, rows: number): void;
  interrupt(): void;
  dispose(): void;
  closed(): boolean;
}>;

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
