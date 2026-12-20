import type { listeners } from "../../core/src/index.ts";

import type { Input, Output } from "../../kernel/src/index.ts";

export type Run = Readonly<{
  text: string;
  style: string;
}>;

export type Cell = Readonly<{
  char: string;
  style: string;
}>;

export type Changes = Readonly<{
  dropped: number;
  changed: Set<number>;
}>;

export interface Screen {
  write(text: string): void;
  resize(columns: number, rows: number): void;
  lines(): ReadonlyArray<ReadonlyArray<Cell>>;
  cursor(): Readonly<{ row: number; column: number }>;
  take(): Changes;
  size(): Readonly<{ columns: number; rows: number }>;
}

export interface Grid {
  readonly lines: Array<Array<Cell>>;
  columns: number;
  rows: number;
  row: number;
  column: number;
  readonly style: Set<string>;
  styleKey: string;
  dropped: number;
  changed: Set<number>;
  pending: string;
}

export type Action = (grid: Grid, first: number, values: ReadonlyArray<number>) => void;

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

export type KeyInput = Readonly<{
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}>;

export type KeyAction =
  | Readonly<{ kind: "data"; data: string }>
  | Readonly<{ kind: "interrupt" }>
  | Readonly<{ kind: "ignore" }>;

export type TerminalDisplay = Pick<Tty, "input" | "interrupt" | "resize"> &
  Readonly<{
    screen: Pick<Screen, "take" | "lines" | "cursor">;
    onChange: ReturnType<typeof listeners<[string]>>["add"];
  }>;

export interface TerminalView {
  focus(): void;
  fit(): void;
  dispose(): void;
}

export type Controls = Pick<Tty, "input" | "interrupt" | "resize">;
