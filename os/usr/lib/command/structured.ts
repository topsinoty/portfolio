import { applyEdits, modify } from "jsonc-parser";
import { parse, stringify } from "smol-toml";
import { type AST, parseTOML } from "toml-eslint-parser";
import { encode } from "../../../../packages/foundation/src/index.ts";
import { UsageError } from "../../../../packages/shell/src/index.ts";
import type { Invocation } from "./arguments.ts";

type Key = string | number;
type KeyPath = ReadonlyArray<Key>;
type Range = readonly [number, number];

function keyPath(path: string) {
  const parts = path.split(".");

  if (
    parts.length > 32 ||
    parts.some((part) => ["", "__proto__", "prototype", "constructor"].includes(part))
  ) {
    throw new UsageError("Choose a safe dotted key");
  }

  return parts.map((part) => {
    const number = Number(part);

    return String(number) === part && number >= 0 && Number.isSafeInteger(number) ? number : part;
  });
}

function valueAt(value: unknown, keys: KeyPath): unknown {
  let current = value;

  for (const key of keys) {
    if (current === null || typeof current !== "object" || !Object.hasOwn(current, key)) {
      throw new Error("Key missing. Check the path with cat");
    }

    const entries: Array<[string, unknown]> = Object.entries(current);

    current = entries.find(([name]) => name === String(key))?.[1];
  }

  return current;
}

function readValue(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function rangeIn(value: AST.TOMLContentNode, keys: KeyPath): Range | undefined {
  let current: AST.TOMLContentNode | undefined = value;

  for (const [index, key] of keys.entries()) {
    if (current?.type === "TOMLInlineTable") {
      return locate(current.body, keys.slice(index));
    }

    if (typeof key !== "number" || current?.type !== "TOMLArray") {
      return undefined;
    }

    current = current.elements[key];
  }

  return current?.range;
}

function locate(items: ReadonlyArray<AST.TOMLKeyValue>, keys: KeyPath): Range | undefined {
  for (const item of items) {
    const names = item.key.keys.map((part) => (part.type === "TOMLBare" ? part.name : part.value));

    if (names.every((name, index) => name === keys[index])) {
      return rangeIn(item.value, keys.slice(names.length));
    }
  }

  return undefined;
}

function tomlLiteral(value: unknown): string {
  if (value === null) {
    throw new UsageError("TOML does not support null");
  }

  if (Array.isArray(value)) {
    const items: ReadonlyArray<unknown> = value;

    return `[${items.map((item) => tomlLiteral(item)).join(", ")}]`;
  }

  if (typeof value === "object") {
    const entries: Array<[string, unknown]> = Object.entries(value);

    return `{ ${entries
      .map(([key, item]) => `${JSON.stringify(key)} = ${tomlLiteral(item)}`)
      .join(", ")} }`;
  }

  return stringify({ v: value }).slice(4).trimEnd();
}

function tomlEdit(source: string, keys: KeyPath, value: unknown) {
  const document = parseTOML(source);
  const body = document.body[0].body;
  const tables = body.filter((entry) => entry.type === "TOMLTable");

  const table = tables.findLast((entry) =>
    entry.resolvedKey.every((part, index) => part === keys[index]),
  );

  const items = table?.body ?? body.filter((entry) => entry.type === "TOMLKeyValue");
  const target = keys.slice(table?.resolvedKey.length ?? 0);
  const found = locate(items, target);
  const literal = tomlLiteral(value);

  if (found) {
    return source.slice(0, found[0]) + literal + source.slice(found[1]);
  }

  if (target.length === 0 || target.some((part) => typeof part === "number")) {
    throw new UsageError("Edit an existing array item or use open");
  }

  const end = table ? tables[tables.indexOf(table) + 1] : tables[0];
  const position = end?.range[0] ?? source.length;
  const start = source.slice(0, position);
  const extra = start && !start.endsWith("\n") ? "\n" : "";
  const key = target.map((part) => JSON.stringify(part)).join(".");

  return `${start + extra + key} = ${literal}\n${source.slice(position)}`;
}

function jsonEdit(source: string, keys: Array<Key>, value: unknown) {
  if (keys.some((key) => typeof key === "number" && key > 100_000)) {
    throw new UsageError("Array index is too large");
  }

  const edits = modify(source, keys, value, {
    formattingOptions: {
      tabSize: 2,
      insertSpaces: true,
    },
  });

  return applyEdits(source, edits);
}

export async function structured(input: Invocation) {
  const { context, name, argument, parameters, print } = input;
  const isWriting = argument(0) === "set";

  if (parameters.length !== (isWriting ? 4 : 3)) {
    throw new UsageError("Pass a value only with set");
  }

  const path = input.path(1);
  const keys = keyPath(argument(2));
  const revision = context.fs.status().revision;
  const source = await input.text(1);

  function document(text: string): unknown {
    return name === "toml" ? parse(text) : JSON.parse(text);
  }

  const current = document(source);

  if (!isWriting) {
    const value = valueAt(current, keys);

    print(typeof value === "string" ? value : JSON.stringify(value));

    return;
  }

  const value = readValue(argument(3));
  const updated = name === "toml" ? tomlEdit(source, keys, value) : jsonEdit(source, keys, value);

  valueAt(document(updated), keys);

  await context.fs.commit(revision, [
    {
      path,
      type: "write",
      value: encode(updated),
    },
  ]);
}
