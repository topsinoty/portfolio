import * as z from "zod/mini";
import { parseDefinition, parseMetadata } from "~/lib/runtime/pkgm";
import { decode } from "~/lib/runtime/core";
import type { FileSystem } from "~/lib/runtime/filesystem/types";

export const appHost = "/lib/runtime/app.ts";
export const appsDirectory = "APPS_DIR";
export const installer = "/libexec/pkgm-install.ts";

const names = z.array(z.string());

export const grantsSchema = z.object({
  read: names,
  write: names,
  uses: names,
});

const record = z.object({
  entry: z.unknown(),
  module: z.object({
    size: z.int(),
  }),
  granted: grantsSchema,
});

export type AppGrants = z.infer<typeof grantsSchema>;

export function recordPath(directory: string, id: string) {
  return `${directory}/${id}.json`;
}

export function archivePath(path: string) {
  return `${path.slice(0, -".json".length)}.zip`;
}

export function modulePath(path: string) {
  return `${path.slice(0, -".json".length)}.js`;
}

function allowed(asked: ReadonlyArray<string>, given: ReadonlyArray<string>) {
  return asked.filter((name) => given.includes(name));
}

export function requested(entry: ReturnType<typeof parseApp>["entry"]): AppGrants {
  return {
    read: [...(entry.read ?? [])],
    write: [...(entry.write ?? [])],
    uses: [...(entry.uses ?? [])],
  };
}

export function parseApp(text: string) {
  const { entry: value, module, granted } = record.parse(JSON.parse(text));
  const entry = parseMetadata("catalog-entry", value);

  if (!entry.provides.includes("app@1")) {
    throw new Error(`NOT_AN_APP: ${entry.id}`);
  }

  const asked = requested(entry);

  return {
    entry,
    module,
    grants: {
      read: allowed(asked.read, granted.read),
      write: allowed(asked.write, granted.write),
      uses: allowed(asked.uses, granted.uses),
    },
  };
}

export function appsFolder(environment: Readonly<Record<string, string>>) {
  return environment["APPS_DIR"] ?? "/";
}

async function meaning(fs: Pick<FileSystem, "read">, name: string) {
  const text = decode(await fs.read(`/share/interfaces/${name}.toml`));

  return `  ${name}: ${parseDefinition(name, text).description}\n`;
}

export async function describe(fs: Pick<FileSystem, "read">, { read, write, uses }: AppGrants) {
  const interfaces = await Promise.all(uses.map(async (name) => meaning(fs, name)));

  const paths = Object.entries({
    read,
    write,
  })
    .filter(([, values]) => values.length > 0)
    .map(([kind, values]) => `  ${kind}: ${values.join(", ")}\n`);

  return [...paths, ...interfaces].join("");
}
