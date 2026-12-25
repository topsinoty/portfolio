import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { moduleFiles } from "../scripts/pkgm/modules.ts";

const roots = { "~/": "os", "@scripts/": "scripts" };

function local(specifier: string) {
  const root = Object.entries(roots).find(([prefix]) => specifier.startsWith(prefix));

  if (root) {
    const [prefix, folder] = root;
    const path = `../${folder}/${specifier.slice(prefix.length)}`;
    const file = new URL(`${path}.ts`, import.meta.url);

    return existsSync(file) ? file : new URL(`${path}/index.ts`, import.meta.url);
  }

  const file = moduleFiles().get(specifier);

  return file === undefined ? undefined : pathToFileURL(file);
}

registerHooks({
  resolve(specifier, context, next) {
    return next(local(specifier)?.href ?? specifier, context);
  },
});
