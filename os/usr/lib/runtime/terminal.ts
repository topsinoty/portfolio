import { link } from "~/usr/lib/runtime/core/port";
import { listeners } from "~/usr/lib/runtime/core";
import type { Input, Output } from "~/usr/lib/program";

export type TtyDisplay = Readonly<{
  write(text: string): void;
  resize(columns: number, rows: number): void;
}>;

export type Tty = Readonly<{
  attach(): Readonly<{ stdin: Input; stdout: Output; stderr: Output }>;
  input(data: string): void;
  resize(columns: number, rows: number): void;
  interrupt(): void;
  dispose(): void;
  closed(): boolean;
}>;

export type Controls = Pick<Tty, "input" | "interrupt" | "resize">;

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

export function serveTty(port: MessagePort): Tty {
  const page = link<TtyDisplay>(port);

  const tty = createTty({
    write(text) {
      page.send("write", text);
    },
    resize(columns, rows) {
      page.send("resize", columns, rows);
    },
  });

  page.expose<Controls>({
    input: tty.input,
    interrupt: tty.interrupt,
    resize: tty.resize,
  });

  return {
    ...tty,
    dispose() {
      tty.dispose();
      page.close();
    },
  };
}
