import type { ProgramContext } from "../../../../packages/kernel/src/index.ts";
import { decode } from "../../../../packages/foundation/src/index.ts";
import {
  resolvePath,
  UsageError,
  type Command,
  type CommandSpec,
} from "../../../../packages/shell/src/index.ts";

interface Options extends CommandSpec {
  readonly count?: readonly [number, number];
  readonly values?: ReadonlyArray<string>;
  readonly exclusive?: ReadonlyArray<string>;
  readonly literal?: boolean;
}

export interface Invocation {
  readonly context: ProgramContext;
  readonly parameters: ReadonlyArray<string>;
  readonly flags: ReadonlyMap<string, string>;
  readonly name: string;
  readonly argument: (index: number) => string;
  readonly path: (index?: number, fallback?: string) => string;
  readonly text: (index?: number) => Promise<string>;
  readonly print: (value: string) => void;
}

function fail(spec: Options): never {
  throw new UsageError(`Use ${spec.usage}`);
}

function check(spec: Options, parameters: Array<string>, flags: Map<string, string>) {
  const [min, max] = spec.count ?? [0, 0];

  if (parameters.length < min || parameters.length > max) {
    fail(spec);
  }

  if (spec.subcommands && !Object.hasOwn(spec.subcommands, parameters[0] ?? "")) {
    fail(spec);
  }

  if ((spec.exclusive?.filter((item) => flags.has(item)).length ?? 0) > 1) {
    fail(spec);
  }
}

function addFlag(flag: string, flags: Map<string, string>, spec: Options, rest: Array<string>) {
  if (!spec.flags || !Object.hasOwn(spec.flags, flag) || flags.has(flag)) {
    fail(spec);
  }

  const value = spec.values?.includes(flag) ? rest.shift() : "";

  if (value === undefined || value.startsWith("-")) {
    fail(spec);
  }

  flags.set(flag, value);
}

function isPositional(word: string) {
  return word === "-" || !word.startsWith("-") || Number.isFinite(Number(word));
}

function parse(parameters: ReadonlyArray<string>, spec: Options) {
  const rest = [...parameters];
  const words: Array<string> = [];
  const flags = new Map<string, string>();
  let isLiteral = spec.literal ?? false;

  while (rest.length > 0) {
    const word = rest.shift() ?? "";

    if (isLiteral || isPositional(word)) {
      words.push(word);
    } else if (word === "--") {
      isLiteral = true;
    } else if (word.startsWith("--")) {
      addFlag(word, flags, spec, rest);
    } else {
      for (const character of word.slice(1)) {
        addFlag(`-${character}`, flags, spec, rest);
      }
    }
  }

  check(spec, words, flags);

  return {
    parameters: words,
    flags,
  };
}

export function integer(input: string, minimum = 0): number {
  const value = Number(input);

  if (!Number.isSafeInteger(value) || value < minimum || String(value) !== input) {
    throw new UsageError(`Expected a whole number from ${String(minimum)}`);
  }

  return value;
}

type Execute =
  ((input: Invocation) => void) | ((input: Invocation) => Promise<void> | Promise<number> | number);

export function createCommand(spec: Options, execute: Execute): Command {
  return {
    spec,
    async run(words, context) {
      const { flags, parameters } = parse(words, spec);

      function argument(index: number) {
        return parameters[index] ?? fail(spec);
      }

      function path(index = 0, fallback?: string) {
        return resolvePath(parameters[index] ?? fallback ?? fail(spec), context);
      }

      const result = await execute({
        context,
        parameters,
        flags,
        argument,
        path,
        name: spec.name,
        async text(index = 0) {
          return decode(await context.fs.read(path(index)));
        },
        print(value) {
          context.stdout.write(`${value}\n`);
        },
      });

      return result ?? 0;
    },
  };
}
