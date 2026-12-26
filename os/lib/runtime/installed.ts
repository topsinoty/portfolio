import type { CatalogEntry, Lock, Packages } from "~/lib/runtime/pkgm";

export function bootInstalls(lock: Lock, packages: Packages): Array<CatalogEntry> {
  const sourced = new Set((packages.sources ?? []).map(([id]) => id));

  return lock.packages.filter((item) => sourced.has(item.id));
}
