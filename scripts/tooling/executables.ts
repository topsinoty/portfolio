import paths from "node:path";
import { evadeCensorSync } from "@endo/evasive-transform";
import { ModuleSource } from "@endo/module-source";
import {
  canonicalBytes,
  comparePaths,
  decode,
  fingerprint,
  sequence,
  type Files,
} from "../../packages/core/src/index.ts";
import { linkModule, type Lock } from "../../packages/pkgm/src/index.ts";
import type { Archive, ModuleFile, Executable } from "../../os/usr/lib/runtime/executable.ts";
import { bundle } from "./compile.ts";

export function compiler() {
  const modules = new Map<string, ModuleFile>();
  const records = new Map<string, Uint8Array>();
  const targets = new Map<string, Executable>();
  const packages = new Map<string, string>();
  const services = new Map<string, string>();

  async function compile(label: string, bytes: Uint8Array, imports: ReadonlyMap<string, string>) {
    const linked = linkModule(decode(bytes), imports);
    const { code } = evadeCensorSync(linked, { sourceType: "module" });
    const record = new ModuleSource(code);
    const encoded = canonicalBytes(record);
    const info = await fingerprint(encoded);

    records.set(info.sha256, encoded);

    modules.set(info.sha256, {
      ...info,
      label,
      imports: record.imports,
    });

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

      const hash = await compile(item.id, bytes, services);

      packages.set(item.id, hash);

      for (const name of item.provides) {
        services.set(`topsi:${name}`, hash);
      }
    });
  }

  async function entry(path: string) {
    const file = `os${path}`;
    const imports = new Map<string, string>();

    for (const [name, hash] of packages) {
      const index = `packages/${name}/src/index.ts`;

      imports.set(paths.relative(paths.dirname(file), index), hash);
    }

    const source = await bundle(file, { external: ["./packages/*/src/index.ts"] });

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
