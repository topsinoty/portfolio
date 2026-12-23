import type { Options, Execute } from "~/lib/command/types";
import { decode } from "~/lib/runtime/core";
import { resolvePath, UsageError, type Command } from "~/lib/command/program";

function fail(spec: Options): never {
  throw new UsageError(`Use ${usageOf(spec)}`);
}

function listed(names: ReadonlyArray<string>) {
  return names.map((name) => ` ${name}`).join("");
}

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
  const flags = Object.keys(spec.flags ?? {})
    .map((flag) => ` [${flag}${spec.values?.includes(flag) ? " value" : ""}]`)
    .join("");

  return formsOf(spec)
    .map(({ parameters, args }) => {
      const more = args ? " [args...]" : "";

      return `${spec.name}${flags}${listed(parameters)}${more}`;
    })
    .join(" | ");
}

function check(spec: Options, parameters: Array<string>, flags: Map<string, string>) {
  const [first = ""] = parameters;
  const form = formsOf(spec).find(({ subcommand }) => !spec.subcommands || subcommand === first);
  const count = form?.parameters.length ?? 0;

  if (!form || parameters.length < count || (!form.args && parameters.length > count)) {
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

function bindingOf(spec: Options) {
  const { subcommands, ...binding } = spec;

  return {
    ...binding,
    usage: usageOf(spec),
    ...(subcommands && {
      subcommands: Object.fromEntries(
        Object.entries(subcommands).map(([name, { description }]) => [name, description]),
      ),
    }),
  };
}

export function createCommand(spec: Options, execute: Execute): Command {
  return {
    spec: bindingOf(spec),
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
      });

      return result ?? 0;
    },
  };
}
