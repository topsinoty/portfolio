import type { pkgm as native } from "@packages/pkgm";
import { definitionValue, pkgm, type CatalogEntry } from "~/lib/runtime/pkgm";
import { decode } from "~/lib/runtime/core";
import type { FileSystem } from "~/lib/runtime/filesystem/types";

export const appsDirectory = "APPS_DIR";

export type AppGrants = native.Grants;

export function recordPath(directory: string, id: string) {
  return `${directory}/${id}.json`;
}

export function modulePath(path: string) {
  return `${path.slice(0, -".json".length)}.js`;
}

export function appRecord(entry: CatalogEntry) {
  return pkgm({ tag: "app-record", val: JSON.stringify(entry) }, "app-record");
}

export function readApp(text: string) {
  return pkgm({ tag: "read-app", val: text }, "app");
}

export function appsFolder(environment: Readonly<Record<string, string>>) {
  return environment["APPS_DIR"] ?? "/";
}

async function definition(fs: Pick<FileSystem, "read">, name: string): Promise<[string, string]> {
  const text = decode(await fs.read(`/share/interfaces/${name}.toml`));

  return [name, JSON.stringify(definitionValue(name, text))];
}

export async function describe(fs: Pick<FileSystem, "read">, granted: AppGrants) {
  const interfaces = await Promise.all(granted.uses.map(async (name) => definition(fs, name)));

  return pkgm({ tag: "describe", val: { granted, interfaces } }, "described");
}
