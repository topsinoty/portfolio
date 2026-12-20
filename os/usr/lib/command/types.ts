import type { CommandSpec } from "../../../../packages/shell/src/index.ts";
import type { ProgramContext } from "../../../../packages/kernel/src/index.ts";

export type Options = CommandSpec &
  Readonly<{
    count?: readonly [number, number];
    values?: ReadonlyArray<string>;
    exclusive?: ReadonlyArray<string>;
    literal?: boolean;
  }>;

export type Invocation = Readonly<{
  context: ProgramContext;
  parameters: ReadonlyArray<string>;
  flags: ReadonlyMap<string, string>;
  name: string;
  argument: (index: number) => string;
  path: (index?: number, fallback?: string) => string;
  text: (index?: number) => Promise<string>;
  print: (value: string) => void;
}>;

export type Execute =
  ((input: Invocation) => void) | ((input: Invocation) => Promise<void> | Promise<number> | number);

export type Match = Readonly<{
  path: string;
  label: string;
}>;

export type Key = string | number;

export type KeyPath = ReadonlyArray<Key>;

export type Range = readonly [number, number];
