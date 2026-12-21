import { parse } from "es-module-lexer/js";
import { create } from "../build/index.js";

export function linkModule(source: string, addresses: ReadonlyMap<string, string>): string {
  const [imports] = parse(source);
  const instance = create({});

  const effects = instance.step({
    type: "link",
    request: JSON.stringify({
      source,
      addresses: Object.fromEntries(addresses),
      imports: imports.map((item) => ({
        kind: item.type,
        specifier: item.type === "import-meta" ? "" : item.specifier,
        start: item.start,
        end: item.end,
      })),
    }),
  });

  const effect = effects[0];

  if (effect?.type === "failed") {
    throw new Error(effect.error);
  }

  if (effect?.type !== "linked") {
    throw new Error("PKGM_NO_LINK");
  }

  return effect.result;
}
