import { comparePaths, encode, type Files } from "~/lib/runtime/core";
import { componentModule } from "~/lib/runtime/transpile";
import { compileModule } from "~/lib/runtime/compile";
import type { Lock } from "~/lib/runtime/pkgm";
import type { Archive, ModuleFile, Executable } from "~/lib/runtime/executable";
import { entryOf } from "~/lib/runtime/packages";
import { bundle, nodeTranspiler } from "~/boot/node/pkgm";

export function compiler() {
  const modules = new Map<string, ModuleFile>();
  const records = new Map<string, Uint8Array>();
  const targets = new Map<string, Executable>();
  const imports = new Map<string, string>();
  const external = ["@packages/*"];
  const services = new Map<string, string>();

  async function compile(
    label: string,
    bytes: Uint8Array,
    dependencies: ReadonlyMap<string, string>,
  ) {
    const { encoded, imports: found, ...info } = await compileModule(bytes, dependencies);

    records.set(info.sha256, encoded);

    const existing = modules.get(info.sha256);

    if (!existing || comparePaths(label, existing.label) < 0) {
      modules.set(info.sha256, {
        ...info,
        label,
        imports: found,
      });
    }

    return info.sha256;
  }

  async function library(lock: Lock, artifacts: Files) {
    const scripts = lock.packages.filter(
      (item) => item.format === "js-module" || item.format === "component",
    );

    const tools = scripts.some((item) => item.format === "component")
      ? await nodeTranspiler()
      : undefined;

    for (const item of scripts) {
      const bytes = artifacts.get(item.sha256);

      if (!bytes) {
        throw new Error(`MISSING_PACKAGE: ${item.id}`);
      }

      const artifact = entryOf(item, bytes);

      const module =
        tools && item.format === "component" ? encode(componentModule(tools, artifact)) : artifact;

      const hash = await compile(item.id, module, services);

      imports.set(`@packages/${item.id}`, hash);

      for (const name of item.provides) {
        services.set(`topsi:${name}`, hash);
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
      const hash = await entry(path);

      targets.set(
        path,
        adapter
          ? {
              entry: adapter,
              target: hash,
            }
          : { entry: hash },
      );
    },
    archive(): Archive {
      return {
        modules: modules
          .values()
          .toArray()
          .toSorted((a, b) => comparePaths(a.sha256, b.sha256)),
        paths: Object.fromEntries(targets),
        services: Object.fromEntries(services),
      };
    },
  };
}
