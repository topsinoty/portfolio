import { comparePaths, type Files } from "~/lib/runtime/core";
import { runnable } from "~/lib/runtime/install";
import { compileModule } from "~/lib/runtime/compile";
import type { Lock } from "~/lib/runtime/pkgm";
import type { Archive, ModuleFile, Executable } from "~/lib/runtime/executable";
import { bundle, nodeIO } from "@tools/pkgm";

export function compiler() {
  const modules = new Map<string, ModuleFile>();
  const records = new Map<string, Uint8Array>();
  const targets = new Map<string, Executable>();
  const imports = new Map<string, string>();
  const external = ["@packages/*"];
  const services = new Map<string, string>();

  function compile(label: string, bytes: Uint8Array, dependencies: ReadonlyMap<string, string>) {
    const { encoded, imports: found, size } = compileModule(bytes, dependencies);

    records.set(label, encoded);

    modules.set(label, {
      label,
      size,
      imports: found,
    });

    return label;
  }

  async function library(lock: Lock, artifacts: Files) {
    for (const item of lock.packages) {
      const bytes = artifacts.get(item.id);

      if (!bytes) {
        throw new Error(`MISSING_PACKAGE: ${item.id}`);
      }

      const label = compile(`/packages/${item.id}`, await runnable(item, bytes, nodeIO), services);

      imports.set(`@packages/${item.id}`, label);

      for (const name of item.provides) {
        services.set(`topsi:${name}`, label);
      }
    }

    const command = "/lib/command";
    const program = "/lib/program";

    imports.set(`~${program}`, await entry(`${program}/index.ts`));
    imports.set(`~${command}`, await entry(`${command}/index.ts`));
    external.push(`~${command}`, `~${program}`);
  }

  async function entry(path: string) {
    const source = await bundle(`os${path}`, { external });

    return compile(path, source, imports);
  }

  return {
    entry,
    library,
    records,
    async program(path: string, adapter?: string) {
      const label = await entry(path);

      targets.set(
        path,
        adapter
          ? {
              entry: adapter,
              target: label,
            }
          : { entry: label },
      );
    },
    archive(): Archive {
      return {
        modules: modules
          .values()
          .toArray()
          .toSorted((a, b) => comparePaths(a.label, b.label)),
        paths: Object.fromEntries(targets),
        services: Object.fromEntries(services),
      };
    },
  };
}
