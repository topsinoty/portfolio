import { existsSync } from "node:fs";
import { registerHooks } from "node:module";

function local(specifier: string) {
  if (specifier.startsWith("~/")) {
    const path = `../os/${specifier.slice(2)}`;
    const file = new URL(`${path}.ts`, import.meta.url);

    return existsSync(file) ? file : new URL(`${path}/index.ts`, import.meta.url);
  }

  if (specifier.startsWith("@packages/")) {
    const [, name, part, ...rest] = specifier.split("/");

    if (name && rest.length === 0 && (part === undefined || part === "node")) {
      const barrel = new URL(`../packages/${name}/${part ?? "src"}/index.ts`, import.meta.url);

      return existsSync(barrel) ? barrel : undefined;
    }
  }

  return undefined;
}

registerHooks({
  resolve(specifier, context, next) {
    return next(local(specifier)?.href ?? specifier, context);
  },
});
