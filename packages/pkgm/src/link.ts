import { parse } from "es-module-lexer/js";

export function linkModule(source: string, addresses: ReadonlyMap<string, string>): string {
  const [imports] = parse(source);
  const chunks: Array<string> = [];
  let position = 0;

  const dependencies = imports.filter((item) => item.type !== "import-meta");

  for (const item of dependencies) {
    if (item.type !== "static" && item.type !== "reexport-star") {
      throw new Error("DYNAMIC_DEPENDENCY");
    }

    const address = addresses.get(item.specifier);

    if (!address) {
      throw new Error(`UNDECLARED_DEPENDENCY: ${item.specifier}`);
    }

    chunks.push(source.slice(position, item.start), address);
    position = item.end;
  }

  chunks.push(source.slice(position));

  return chunks.join("");
}
