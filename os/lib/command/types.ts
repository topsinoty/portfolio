import type { Plain } from "~/lib/runtime/core";
import type { Grants } from "~/lib/runtime/kernel";
import type { ProgramContext } from "~/lib/program";
import type { shell } from "@packages/shell";

type ShellBinding = Plain<shell.Binding>;

export type CommandSpec = Readonly<
  Omit<ShellBinding, "package" | "path" | "sources"> & {
    sources?: ReadonlyArray<string>;
    grants?: Grants;
  }
>;

export type Binding = CommandSpec & Pick<ShellBinding, "package" | "path">;

type Positionals = Readonly<{
  parameters?: ReadonlyArray<string>;
  args?: boolean;
}>;

export type Options = Omit<CommandSpec, "usage" | "subcommands" | "flags"> &
  Positionals &
  Readonly<{
    subcommands?: Readonly<Record<string, Positionals & Readonly<{ description: string }>>>;
    literal?: boolean;
  }>;

export type Invocation = Readonly<{
  context: ProgramContext;
  parameters: ReadonlyArray<string>;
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
