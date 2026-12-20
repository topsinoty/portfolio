import { parse } from "smol-toml";
import * as z from "zod/mini";
import { decode, messageOf } from "../../foundation/src/index.ts";
import type { FileSystem } from "../../fs/src/index.ts";

const home = "/home/visitor";

const wmSchema = z.strictObject({
  gap: z.int().check(z.minimum(0), z.maximum(64)),
  min_width: z.int().check(z.minimum(320), z.maximum(4000)),
  keys: z.strictObject({
    modifier: z.enum(["Alt", "Control", "Meta"]),
  }),
});

const pickerSchema = z.strictObject({
  position: z.enum(["top", "centre"]),
  lines: z.int().check(z.minimum(3), z.maximum(40)),
  sources: z.array(z.enum(["apps", "commands", "files"])),
});

export type WmSettings = z.infer<typeof wmSchema>;
export type PickerSettings = z.infer<typeof pickerSchema>;

export const wmDefaults: WmSettings = {
  gap: 12,
  min_width: 760,
  keys: { modifier: "Alt" },
};

export const pickerDefaults: PickerSettings = {
  position: "top",
  lines: 12,
  sources: ["apps", "commands", "files"],
};

export interface Loaded<T> {
  readonly value: T;
  readonly problem?: string;
}

function isTable(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function merge(base: unknown, override: unknown): unknown {
  if (!isTable(base) || !isTable(override)) {
    return override;
  }

  const result: Record<string, unknown> = { ...base };

  for (const [key, value] of Object.entries(override)) {
    result[key] = merge(base[key], value);
  }

  return result;
}

function lineOf(text: string, key: string) {
  const index = text.split("\n").findIndex((line) => line.trimStart().startsWith(key));

  return Math.max(index + 1, 1);
}

async function readText(fs: FileSystem, path: string) {
  const info = await fs.stat(path);

  return info?.type === "file" ? decode(await fs.read(path)) : undefined;
}

interface Source {
  readonly path: string;
  readonly text: string;
}

interface Layer {
  readonly value?: unknown;
  readonly problem?: string;
}

function parseLayer(source: Source): Layer {
  try {
    return { value: parse(source.text) };
  } catch (error) {
    return { problem: `${source.path}: ${messageOf(error)}` };
  }
}

function combine<T>(sources: ReadonlyArray<Source>, schema: z.ZodMiniType<T>, defaults: T) {
  let combined: unknown = defaults;

  for (const source of sources) {
    const layer = parseLayer(source);
    const checked = schema.safeParse(merge(combined, layer.value));

    if (layer.problem !== undefined) {
      return { problem: layer.problem };
    }

    if (!checked.success) {
      const issue = checked.error.issues[0];
      const key = String(issue?.path.at(-1) ?? "");
      const line = String(lineOf(source.text, key));

      return {
        problem: `${source.path}:${line}: ${key} ${issue?.message ?? "is invalid"}. The last good settings stay.`,
      };
    }

    combined = checked.data;
  }

  return { value: schema.parse(combined) };
}

export async function loadSettings<T>(
  fs: FileSystem,
  name: string,
  schema: z.ZodMiniType<T>,
  defaults: T,
  last: T,
): Promise<Loaded<T>> {
  const paths = [`/etc/${name}.toml`, `${home}/.config/${name}.toml`];

  const texts = await Promise.all(
    paths.map(async (path) => ({
      path,
      text: await readText(fs, path),
    })),
  );

  const sources = texts.filter((item): item is Source => item.text !== undefined);

  const result = combine(sources, schema, defaults);

  return result.value === undefined
    ? {
        value: last,
        problem: result.problem ?? "Settings are invalid",
      }
    : { value: result.value };
}

export async function loadWm(fs: FileSystem, last: WmSettings = wmDefaults) {
  return loadSettings(fs, "wm", wmSchema, wmDefaults, last);
}

export async function loadPicker(fs: FileSystem, last: PickerSettings = pickerDefaults) {
  return loadSettings(fs, "picker", pickerSchema, pickerDefaults, last);
}
