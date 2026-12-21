import { definition, isValidDefinition, type Definition } from "./schema.ts";
import { parse } from "smol-toml";

export function parseDefinition(contract: string, text: string): Definition {
  const spec = definition.parse(parse(text));

  if (!isValidDefinition(contract, spec)) {
    throw new Error(`INCOMPATIBLE: ${contract}`);
  }

  return spec;
}
