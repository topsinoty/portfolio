import { parse as parseModule } from "es-module-lexer/js";
import { decode, encode, fingerprint } from "~/usr/lib/runtime/core";
import { pkgm } from "~/usr/lib/runtime/pkgm";

export function linkModule(source: string, addresses: ReadonlyMap<string, string>): string {
  const [found] = parseModule(source);

  const request = JSON.stringify({
    source,
    addresses: Object.fromEntries(addresses),
    imports: found.map((item) => ({
      kind: item.type,
      specifier: item.type === "import-meta" ? "" : item.specifier,
      start: item.start,
      end: item.end,
    })),
  });

  return pkgm({ link: { request } }, "linked").result;
}

export async function compileModule(bytes: Uint8Array, dependencies: ReadonlyMap<string, string>) {
  const source = decode(bytes);
  const [found] = parseModule(source);
  const encoded = encode(linkModule(source, dependencies));

  const imports = new Set(found.flatMap((item) => dependencies.get(item.specifier ?? "") ?? []));

  return {
    ...(await fingerprint(encoded)),
    encoded,
    imports: [...imports],
  };
}
