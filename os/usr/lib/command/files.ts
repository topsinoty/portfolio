import type { Match, Invocation } from "~/usr/lib/command/types";
import { decode, normalize, sha256 } from "~/usr/lib/runtime/core";
import { sequence } from "~/usr/lib/runtime/core";
import { integer } from "~/usr/lib/command/arguments";

export async function listFiles(input: Invocation) {
  const { context, flags, print, name } = input;
  const base = input.path(0, ".");
  const fs = context.fs;

  const info = await fs.stat(base);

  if (info?.type === "file") {
    print(base);

    return;
  }

  async function walk(directory: string, indent: string): Promise<void> {
    context.signal.throwIfAborted();
    const children = await fs.list(directory);
    const visible = children.filter((item) => flags.has("-a") || !item.name.startsWith("."));

    await sequence(visible, async (item) => {
      const isFolder = item.type === "directory";

      print(indent + item.name + (isFolder ? "/" : ""));

      if (name === "tree" && isFolder) {
        await walk(normalize(item.name, directory), `${indent}  `);
      }
    });
  }

  await walk(base, "");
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

export async function count(input: Invocation) {
  const value = await input.context.fs.read(input.path());
  const text = decode(value);
  const rows = text.split("\n").length - 1;

  if (input.flags.has("-l")) {
    input.print(String(rows));

    return;
  }

  let wasBlank = true;
  let words = 0;

  for (const character of text) {
    const isBlank = character.trim() === "";

    if (wasBlank && !isBlank) {
      words += 1;
    }

    wasBlank = isBlank;
  }

  input.print([rows, words, value.byteLength].join(" "));
}

export async function hash(input: Invocation) {
  const bytes = await input.context.fs.read(input.path());

  input.print(await sha256(bytes));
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

export async function grep(input: Invocation) {
  const files = await targets(input);
  const result = { matches: 0 };

  await sequence(files, async ({ path, label }) => {
    const bytes = await input.context.fs.read(path);

    if (bytes.includes(0)) {
      return;
    }

    const hits = findLines(decode(bytes), input);
    const prefix = files.length === 1 ? "" : `${label}:`;

    result.matches += hits.length;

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
  });

  return result.matches > 0 ? 0 : 1;
}

export async function createFile(input: Invocation) {
  const fs = input.context.fs;
  const path = input.path();
  const revision = fs.status().revision;

  if (await fs.stat(path)) {
    throw new Error(`File exists. Use open ${path}`);
  }

  await fs.commit(revision, [
    {
      path,
      type: "write",
      value: new Uint8Array(),
    },
  ]);

  input.context.stdout.write(`Created ${path}. Type open ${path} to edit it.\n`);
}
