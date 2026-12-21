import type { Options, Execute } from "~/usr/lib/command/types";
import { decode, messageOf } from "@packages/core";
import { parseCommand } from "@packages/shell";
import { resolvePath, UsageError, type Command } from "~/usr/lib/command/program";

function fail(spec: Options): never {
  throw new UsageError(`Use ${spec.usage}`);
}

function parse(parameters: ReadonlyArray<string>, spec: Options) {
  try {
    const parsed = parseCommand(
      {
        usage: spec.usage,
        ...(spec.count ? { count: [spec.count[0], spec.count[1]] } : {}),
        ...(spec.flags ? { flags: spec.flags } : {}),
        ...(spec.subcommands ? { subcommands: spec.subcommands } : {}),
        ...(spec.values ? { values: [...spec.values] } : {}),
        ...(spec.exclusive ? { exclusive: [...spec.exclusive] } : {}),
        ...(spec.literal === undefined ? {} : { literal: spec.literal }),
      },
      { parameters: [...parameters] },
    );

    return {
      parameters: parsed.parameters,
      flags: new Map(Object.entries(parsed.flags)),
    };
  } catch (error) {
    throw new UsageError(messageOf(error));
  }
}

export function integer(input: string, minimum = 0): number {
  const value = Number(input);

  if (!Number.isSafeInteger(value) || value < minimum || String(value) !== input) {
    throw new UsageError(`Expected a whole number from ${String(minimum)}`);
  }

  return value;
}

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
