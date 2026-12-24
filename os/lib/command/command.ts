import type { CommandSpec, Execute, Options } from "~/lib/command/types";
import { decode, expandHome, normalize } from "~/lib/runtime/core";
import { UsageError } from "~/lib/command/errors";
import type { ProgramContext } from "~/lib/program";

function formsOf(spec: Options) {
  if (!spec.subcommands) {
    return [
      {
        subcommand: "",
        parameters: spec.parameters ?? [],
        args: spec.args,
      },
    ];
  }

  return Object.entries(spec.subcommands).map(([subcommand, form]) => ({
    subcommand,
    parameters: [subcommand, ...(form.parameters ?? [])],
    args: form.args,
  }));
}

function usageOf(spec: Options) {
  return formsOf(spec)
    .map(({ parameters, args }) =>
      [spec.name, ...parameters, ...(args ? ["[args...]"] : [])].join(" "),
    )
    .join(" | ");
}

function fail(spec: Options): never {
  throw new UsageError(`Use ${usageOf(spec)}`);
}

function isPositional(word: string) {
  return word === "-" || !word.startsWith("-") || Number.isFinite(Number(word));
}

function check(spec: Options, parameters: ReadonlyArray<string>) {
  const [first = ""] = parameters;
  const form = formsOf(spec).find(({ subcommand }) => !spec.subcommands || subcommand === first);
  const count = form?.parameters.length ?? 0;

  if (!form || parameters.length < count || (!form.args && parameters.length > count)) {
    fail(spec);
  }
}

function parse(words: ReadonlyArray<string>, spec: Options) {
  const parameters: Array<string> = [];
  let isLiteral = spec.literal ?? false;

  for (const word of words) {
    if (isLiteral || isPositional(word)) {
      parameters.push(word);
    } else if (word === "--") {
      isLiteral = true;
    } else {
      fail(spec);
    }
  }

  check(spec, parameters);

  return parameters;
}

function resolvePath(value: string, context: Pick<ProgramContext, "env" | "cwd">) {
  return normalize(expandHome(value, context.env["HOME"] ?? "/"), context.cwd);
}

export class Command {
  readonly #options: Options;
  readonly #execute: Execute;
  readonly spec: CommandSpec;

  readonly run = async (words: ReadonlyArray<string>, context: ProgramContext) => {
    const spec = this.#options;
    const parameters = parse(words, spec);

    function argument(index: number) {
      return parameters[index] ?? fail(spec);
    }

    function path(index = 0, fallback?: string) {
      return resolvePath(parameters[index] ?? fallback ?? fail(spec), context);
    }

    const result = await this.#execute({
      context,
      parameters,
      argument,
      path,
      name: spec.name,
      async text(index = 0) {
        return decode(await context.fs.read(path(index)));
      },
    });

    return result ?? 0;
  };

  constructor(options: Options, execute: Execute) {
    const { subcommands, ...binding } = options;

    this.#options = options;
    this.#execute = execute;

    this.spec = {
      ...binding,
      usage: usageOf(options),
      ...(subcommands && {
        subcommands: Object.fromEntries(
          Object.entries(subcommands).map(([name, { description }]) => [name, description]),
        ),
      }),
    };
  }
}
