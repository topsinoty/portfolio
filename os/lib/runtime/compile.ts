import { parse as parseModule } from "es-module-lexer/js";
import * as z from "zod/mini";
import { pkgm } from "~/lib/runtime/pkgm";
import { archive } from "~/lib/runtime/schema";

export function lexImports(source: string) {
  const [found] = parseModule(source);

  return found.map((item) => ({
    kind: item.type,
    specifier: item.type === "import-meta" ? "" : item.specifier,
    start: item.start,
    end: item.end,
  }));
}

export function linkModule(source: string, addresses: ReadonlyMap<string, string>): string {
  const request = JSON.stringify({
    source,
    addresses: Object.fromEntries(addresses),
    imports: lexImports(source),
  });

  return pkgm({ tag: "link", val: request }, "linked");
}

const record = z.tuple([z.string(), z.string()]);

const built = z.object({ archive, records: z.array(record) });

export type ArchivePackage = Readonly<{
  id: string;
  version: string;
  provides: ReadonlyArray<string>;
  install: boolean;
  source: string;
}>;

export type ArchiveEntry = Readonly<{
  path: string;
  source: string;
  library?: string;
  adapter?: string;
  program?: boolean;
}>;

export function buildArchive(
  packages: ReadonlyArray<ArchivePackage>,
  entries: ReadonlyArray<ArchiveEntry>,
) {
  const request = JSON.stringify({
    packages: packages.map((item) => ({ ...item, imports: lexImports(item.source) })),
    entries: entries.map((item) => ({ ...item, imports: lexImports(item.source) })),
  });

  return built.parse(JSON.parse(pkgm({ tag: "archive", val: request }, "archived")));
}
