import { existsSync, readFileSync, readdirSync } from "node:fs";
import { parse } from "smol-toml";
import { fileURLToPath } from "node:url";
import * as z from "zod/mini";

const catalogEntry = z.object({ id: z.string(), provides: z.array(z.string()) });
const lock = z.object({ packages: z.array(catalogEntry) });

function locked(kind: string) {
  const text = readFileSync(new URL(`../../os/var/lib/pkgm/${kind}.lock`, import.meta.url), "utf8");

  return lock.parse(JSON.parse(text)).packages;
}

const modules = new URL("../../modules/", import.meta.url);

function descriptor(name: string) {
  const file = new URL(`${name}/package.toml`, modules);

  return existsSync(file) ? [catalogEntry.parse(parse(readFileSync(file, "utf8")))] : [];
}

function local() {
  return readdirSync(modules).flatMap((name) => descriptor(name));
}

const providers = new Map(
  [...locked("boot"), ...locked("build"), ...local()].flatMap(({ id, provides }) =>
    provides.map((name): [string, string] => [name, id]),
  ),
);

function built(id: string) {
  return [`../../modules/${id}/build/index.js`, `../../node_modules/@packages/${id}/index.js`]
    .map((path) => new URL(path, import.meta.url))
    .find((entry) => existsSync(entry));
}

export function moduleFiles() {
  return new Map(
    providers.entries().flatMap(([name, id]): Array<[string, string]> => {
      const file = built(id);

      return file ? [[`@modules/${name}`, fileURLToPath(file)]] : [];
    }),
  );
}
