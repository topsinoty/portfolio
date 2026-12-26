import type { pkgm as native } from "@modules/pkgm@1";
import { parseMetadata, pkgm, type CatalogEntry } from "~/lib/runtime/pkgm";
import { missing } from "~/lib/runtime/filesystem/missing";
import { decode } from "~/lib/runtime/core";
import type { FileSystem } from "~/lib/runtime/filesystem/types";

export const appsDirectory = "APPS_DIR";

export type AppGrants = native.Grants;

export type Interfaces = Array<[string, string]>;

export function interfaceName(path: string) {
  return (path.split("/").at(-1) ?? path).replace(".wit", "");
}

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

export async function appRecords(fs: Pick<FileSystem, "read" | "list" | "stat">, folder: string) {
  if ((await fs.stat(folder)) === missing) {
    return [];
  }

  const listed = await fs.list(folder);

  return Promise.all(
    listed
      .filter(({ name }) => name.endsWith(".json"))
      .map(async ({ name }) => decode(await fs.read(`${folder}/${name}`))),
  );
}

export async function installedInterfaces(
  fs: Pick<FileSystem, "read" | "list" | "stat">,
  folder: string,
  except?: string,
): Promise<Interfaces> {
  const text = decode(await fs.read("/var/lib/pkgm/boot.lock"));
  const lock = parseMetadata("lock", JSON.parse(text));
  const records = await appRecords(fs, folder);
  const apps = records.map((record) => readApp(record).entry);
  const others = [...lock.packages, ...apps].filter(({ id }) => id !== except);

  return others.flatMap(({ wit = [] }) =>
    wit.map(([name, source]): [string, string] => [`${name}.wit`, source]),
  );
}

export function describe(granted: AppGrants, known: Interfaces) {
  const texts = new Map(known.map(([path, text]) => [interfaceName(path), text]));
  const interfaces = granted.uses.map((name): [string, string] => [
    name,
    JSON.stringify({ contract: name, wit: texts.get(name) ?? "" }),
  ]);

  return pkgm({ tag: "describe", val: { granted, interfaces } }, "described");
}

export function removable(id: string, records: Array<string>) {
  pkgm({ tag: "removable", val: { id, records } }, "removable");
}
