import type { CatalogEntry, Lock, Packages } from "~/lib/runtime/pkgm";

export const installedPlace = "STATE_DIR/packages";

export type Installed = Pick<CatalogEntry, "id" | "version">;

export function bootInstalls(lock: Lock, packages: Packages): Array<CatalogEntry> {
  const sourced = new Set((packages.sources ?? []).map(([id]) => id));

  return lock.packages.filter((item) => sourced.has(item.id));
}

export function installedFolder(stateDirectory: string) {
  return `${stateDirectory}/packages`;
}

export function installedFile(stateDirectory: string, { id, version }: Installed) {
  return `${installedFolder(stateDirectory)}/${id}@${version}.js`;
}
