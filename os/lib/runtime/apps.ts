import type { pkgm as native } from "@packages/pkgm";
import { parseDefinition, pkgm, type CatalogEntry } from "~/lib/runtime/pkgm";
import { decode } from "~/lib/runtime/core";
import type { FileSystem } from "~/lib/runtime/filesystem/types";

export const appHost = "/lib/runtime/app.ts";
export const appsDirectory = "APPS_DIR";

export type AppGrants = native.Grants;

export function recordPath(directory: string, id: string) {
  return `${directory}/${id}.json`;
}

export function modulePath(path: string) {
  return `${path.slice(0, -".json".length)}.js`;
}

export function appRecord(entry: CatalogEntry) {
  return pkgm(
    {
      tag: "app-record",
      val: JSON.stringify(entry),
    },
    "app-record",
  );
}

export function readApp(text: string) {
  return pkgm(
    {
      tag: "read-app",
      val: text,
    },
    "app",
  );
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
