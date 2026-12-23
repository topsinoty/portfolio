import type { CommandSpec } from "~/lib/command/program";
import type { ProgramContext } from "~/lib/program";

type Positionals = Readonly<{
  parameters?: ReadonlyArray<string>;
  args?: boolean;
}>;

export type Options = Omit<CommandSpec, "usage" | "subcommands"> &
  Positionals &
  Readonly<{
    subcommands?: Readonly<Record<string, Positionals & Readonly<{ description: string }>>>;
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
}>;

export type Execute =
  ((input: Invocation) => void) | ((input: Invocation) => Promise<void> | Promise<number> | number);

export type Match = Readonly<{
  path: string;
  label: string;
}>;

export type Key = string | number;
