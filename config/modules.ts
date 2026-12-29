import { existsSync } from "node:fs";
import { registerHooks } from "node:module";

const roots = { "~/": "os", "@scripts/": "scripts", "@contracts/": "build/contracts" };

function local(specifier: string) {
  const root = Object.entries(roots).find(([prefix]) => specifier.startsWith(prefix));

  if (!root) {
    return undefined;
  }

  const [prefix, folder] = root;
  const path = `../${folder}/${specifier.slice(prefix.length)}`;
  const file = new URL(`${path}.ts`, import.meta.url);

  return existsSync(file) ? file : new URL(`${path}/index.ts`, import.meta.url);
}

registerHooks({
  resolve(specifier, context, next) {
    return next(local(specifier)?.href ?? specifier, context);
  },
});
