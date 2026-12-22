import { evadeCensorSync } from "@endo/evasive-transform";
import { ModuleSource } from "@endo/module-source";
import {
  canonicalBytes,
  comparePaths,
  decode,
  fingerprint,
  sequence,
  type Files,
} from "~/usr/lib/runtime/core";
import type { Lock } from "~/usr/lib/runtime/pkgm";
import type { Archive, ModuleFile, Executable } from "~/usr/lib/runtime/executable";
import { entryOf } from "~/usr/lib/runtime/packages";
import { bundle, linkModule } from "~/boot/node/pkgm";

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
    const linked = linkModule(decode(bytes), dependencies);
    const { code } = evadeCensorSync(linked, { sourceType: "module" });
    const record = new ModuleSource(code);
    const encoded = canonicalBytes(record);
    const info = await fingerprint(encoded);

    records.set(info.sha256, encoded);

    const existing = modules.get(info.sha256);

    if (!existing || comparePaths(label, existing.label) < 0) {
      modules.set(info.sha256, {
        ...info,
        label,
        imports: record.imports,
      });
    }

    return info.sha256;
  }

  async function library(lock: Lock, artifacts: Files) {
    await sequence(lock.packages, async (item) => {
      if (item.format !== "js-module") {
        return;
      }

      const bytes = artifacts.get(item.sha256);

      if (!bytes) {
        throw new Error(`MISSING_PACKAGE: ${item.id}`);
      }

      const hash = await compile(item.id, entryOf(item, bytes), services);

      imports.set(`@packages/${item.id}`, hash);

      for (const name of item.provides) {
        services.set(`topsi:${name}`, hash);
      }
    });

    const command = "/usr/lib/command";
    const program = "/usr/lib/program";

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
    async program(path: string, adapter?: string, grants: ReadonlyArray<string> = []) {
      const hash = await entry(path);

      targets.set(
        path,
        adapter
          ? {
              grants,
              entry: adapter,
              target: hash,
            }
          : {
              entry: hash,
              grants,
            },
      );
    },
    archive(): Archive {
      return {
        modules: modules
          .values()
          .toArray()
          .toSorted((a, b) => comparePaths(a.sha256, b.sha256)),
        paths: Object.fromEntries(targets),
      };
    },
  };
}
