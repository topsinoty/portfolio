import { definition, interfaceName } from "./schema.ts";
import type { Definition } from "./types.ts";
import { parse } from "smol-toml";

export function parseDefinition(contract: string, text: string): Definition {
  const spec = definition.parse(parse(text));
  const [major = "", minor, ...extra] = spec.version.split(".");
  const name = `${spec.name}@${major}`;

  const isVersion =
    extra.length === 0 &&
    Number.isSafeInteger(Number(minor)) &&
    String(Number(minor)) === minor &&
    Number(minor) >= 0;

  if (!isVersion || name !== contract || !interfaceName.safeParse(name).success) {
    throw new Error(`INCOMPATIBLE: ${contract}`);
  }

  return spec;
}
