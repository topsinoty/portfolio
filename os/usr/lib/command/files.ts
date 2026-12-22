import type { Match, Invocation } from "~/usr/lib/command/types";
import { decode, normalize } from "~/usr/lib/runtime/core";
import { integer } from "~/usr/lib/command/arguments";

export async function listFiles(input: Invocation) {
  const { context, flags, print } = input;
  const base = input.path(0, ".");
  const info = await context.fs.stat(base);

  if (info?.type === "file") {
    print(base);

    return;
  }

  const children = await context.fs.list(base);

  const visible = children.filter((entry) => flags.has("-a") || !entry.name.startsWith("."));

  for (const item of visible) {
    print(item.name + (item.type === "directory" ? "/" : ""));
  }
}

function lines(value: string) {
  return value.endsWith("\n") ? value.slice(0, -1).split("\n") : value.split("\n");
}

export async function head(input: Invocation) {
  const length = integer(input.flags.get("-n") ?? "10");
  const text = await input.text();
  const words = lines(text);

  input.context.stdout.write(
    words.length <= length
      ? text
      : words
          .slice(0, length)
          .map((word) => `${word}\n`)
          .join(""),
  );
}

async function targets(input: Invocation): Promise<Array<Match>> {
  const names = input.parameters.slice(1);

  const result = await Promise.all(
    (names.length > 0 ? names : ["."]).map(async (label, index) => {
      const path = input.path(index + 1, ".");
      const fs = input.context.fs;

      const info = await fs.stat(path);

      if (info?.type !== "directory") {
        return [
          {
            path,
            label,
          },
        ];
      }

      const children = await fs.list(path);

      return children
        .filter((item) => item.type === "file")
        .map((item) => ({
          path: normalize(item.name, path),
          label: label === "." ? item.name : `${label}/${item.name}`,
        }));
    }),
  );

  return result.flat();
}

function findLines(text: string, input: Invocation) {
  const normalizeCase = (value: string) => (input.flags.has("-i") ? value.toLowerCase() : value);
  const needle = normalizeCase(input.argument(0));

  return text ? lines(text).filter((line) => normalizeCase(line).includes(needle)) : [];
}

function printHits(input: Invocation, label: string, hits: ReadonlyArray<string>, prefix: string) {
  if (input.flags.has("-l")) {
    if (hits.length > 0) {
      input.print(label);
    }
  } else if (input.flags.has("-c")) {
    input.print(prefix + String(hits.length));
  } else {
    for (const line of hits) {
      input.print(prefix + line);
    }
  }
}

export async function grep(input: Invocation) {
  const files = await targets(input);

  const found = await Promise.all(
    files.map(async ({ path, label }) => {
      const bytes = await input.context.fs.read(path);

      return bytes.includes(0)
        ? []
        : [
            {
              label,
              hits: findLines(decode(bytes), input),
            },
          ];
    }),
  );

  let matches = 0;

  for (const { label, hits } of found.flat()) {
    matches += hits.length;
    printHits(input, label, hits, files.length === 1 ? "" : `${label}:`);
  }

  return matches > 0 ? 0 : 1;
}
