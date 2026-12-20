import { canonicalBytes, comparePaths, decode, sha256 } from "../../foundation/src/index.ts";
import {
  catalogSchema,
  distributionSchema,
  lockSchema,
  isUnique,
  type AppSelection,
  type CatalogEntry,
  type Distribution,
  type Lock,
} from "./schema.ts";

export function packageKey(item: Pick<CatalogEntry, "id" | "version">): string {
  return `${item.id}@${item.version}`;
}

function assertUnique(values: Array<string>, subject: string): void {
  if (!isUnique(values)) {
    throw new Error(`DUPLICATE_${subject}`);
  }
}

const multiple = new Set(["program@1", "command@1", "app@1"]);

function providers(packages: Array<CatalogEntry>): Map<string, Array<CatalogEntry>> {
  const services = new Map<string, Array<CatalogEntry>>();

  for (const entry of packages) {
    for (const name of entry.provides) {
      const existing = services.get(name) ?? [];

      if (existing.length > 0 && !multiple.has(name)) {
        throw new Error(`MULTIPLE_PROVIDERS: ${name}`);
      }

      existing.push(entry);
      services.set(name, existing);
    }
  }

  return services;
}

export function dependencyOrder(packages: Array<CatalogEntry>): Array<CatalogEntry> {
  assertUnique(
    packages.map((item) => item.id),
    "ID",
  );

  assertUnique(
    packages.flatMap((item) => item.commands),
    "COMMAND",
  );

  const services = providers(packages);
  const stack = new Set<string>();
  const ordered = new Map<string, CatalogEntry>();

  function visit(item: CatalogEntry): void {
    if (ordered.has(item.id)) {
      return;
    }

    if (stack.has(item.id)) {
      throw new Error(`CYCLE: ${item.id}`);
    }

    stack.add(item.id);

    for (const name of item.requires) {
      const candidates = services.get(name);

      if (!candidates) {
        throw new Error(`${item.id}: MISSING_SERVICE: ${name}`);
      }

      for (const provider of candidates) {
        visit(provider);
      }
    }

    stack.delete(item.id);
    ordered.set(item.id, item);
  }

  const sorted = packages.toSorted((a, b) => comparePaths(a.id, b.id));

  for (const item of sorted) {
    visit(item);
  }

  return ordered.values().toArray();
}

function resolveSelection(
  keys: Array<string>,
  apps: Array<AppSelection>,
  entries: Array<CatalogEntry>,
): Array<CatalogEntry> {
  assertUnique(
    entries.map((item) => packageKey(item)),
    "CATALOG_ENTRY",
  );

  assertUnique(
    apps.map((app) => app.route),
    "ROUTE",
  );

  assertUnique(
    apps.map((app) => app.command),
    "COMMAND",
  );

  const catalog = new Map(entries.map((item) => [packageKey(item), item]));
  const appKeys = new Map(apps.map((app) => [app.package, app]));

  const selected = [...keys, ...apps.map((app) => app.package)].map((key) => {
    const item = catalog.get(key);

    if (!item) {
      throw new Error(`MISSING_PACKAGE: ${key}`);
    }

    const app = appKeys.get(key);

    if (
      app
        ? item.format === "js-module" || !item.commands.includes(app.command)
        : item.format !== "js-module"
    ) {
      throw new Error(`INVALID_SELECTION: ${key}`);
    }

    return item;
  });

  return dependencyOrder(selected);
}

export async function resolveLock(
  kind: Lock["kind"],
  selection: Distribution,
  catalog: Array<CatalogEntry>,
): Promise<Lock> {
  const distribution = distributionSchema.parse(selection);
  const { packages } = catalogSchema.parse({ packages: catalog });
  const apps = kind === "browser" ? distribution.apps : [];
  const keys = kind === "browser" ? distribution.core : distribution.build;

  return {
    kind,
    apps,
    version: 1,
    selection: await sha256(canonicalBytes(distribution)),
    packages: resolveSelection(keys, apps, packages),
  };
}

export function lockBytes(lock: Lock): Uint8Array<ArrayBuffer> {
  return canonicalBytes(lock);
}

export function verifyLock(bytes: Uint8Array, expected: Lock): Lock {
  const actual = decode(bytes);

  if (decode(lockBytes(expected)) !== actual) {
    throw new Error(`STALE_LOCK: ${expected.kind}`);
  }

  return lockSchema.parse(JSON.parse(actual));
}
