import { existsSync } from "node:fs";
import { registerHooks } from "node:module";

function local(specifier: string) {
  if (specifier.startsWith("~/")) {
    const path = `../os/${specifier.slice(2)}`;
    const file = new URL(`${path}.ts`, import.meta.url);

    return existsSync(file) ? file : new URL(`${path}/index.ts`, import.meta.url);
  }

  if (specifier.startsWith("@packages/")) {
    const [, name, ...rest] = specifier.split("/");

    if (name && rest.length === 0) {
      const entry = new URL(`../packages/${name}/build/index.js`, import.meta.url);

      return existsSync(entry) ? entry : undefined;
    }
  }

  return undefined;
}

registerHooks({
  resolve(specifier, context, next) {
    return next(local(specifier)?.href ?? specifier, context);
  },
});
