import type { Cancel, Input, Output } from "../../kernel/src/index.ts";
import { createScreen, type Screen } from "./screen.ts";

export interface TtySize {
  readonly columns: number;
  readonly rows: number;
}
export interface Attached {
  readonly stdin: Input;
  readonly stdout: Output;
  readonly stderr: Output;
}
export interface Tty {
  attach(): Attached;
  input(data: string): void;
  resize(columns: number, rows: number): void;
  interrupt(): void;
  dispose(): void;
  closed(): boolean;
  size(): TtySize;
  readonly screen: Screen;
  onChange(listener: (text: string) => void): Cancel;
}

function listeners<T extends ReadonlyArray<unknown>>() {
  const set = new Set<(...values: T) => void>();

  return {
    add(listener: (...values: T) => void): Cancel {
      set.add(listener);

      return () => {
        set.delete(listener);
      };
    },
    emit(...values: T) {
      for (const listener of set) {
        listener(...values);
      }
    },
    clear() {
      set.clear();
    },
    hasListeners: () => set.size > 0,
  };
}

export function createTty(columns = 80, rows = 24): Tty {
  const screen = createScreen(columns, rows);
  const data = listeners<[string]>();
  const resized = listeners<[number, number]>();
  const interrupts = listeners<[]>();
  const changes = listeners<[string]>();
  const pending: Array<string> = [];
  let isClosed = false;

  const output: Output = {
    write(text) {
      if (isClosed) {
        return;
      }

      screen.write(text);
      changes.emit(text);
    },
  };

  return {
    screen,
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
    resize(nextColumns, nextRows) {
      screen.resize(nextColumns, nextRows);
      resized.emit(nextColumns, nextRows);
    },
    interrupt() {
      if (!isClosed) {
        interrupts.emit();
      }
    },
    dispose() {
      isClosed = true;

      for (const item of [data, resized, interrupts, changes]) {
        item.clear();
      }
    },
    closed: () => isClosed,
    size: () => screen.size(),
    onChange: (listener) => changes.add(listener),
  };
}
