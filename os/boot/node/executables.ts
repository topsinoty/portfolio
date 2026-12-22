import { evadeCensorSync } from "@endo/evasive-transform";
import { ModuleSource } from "@endo/module-source";
import { create } from "@packages/pkgm/build/index.js";
import { parse as parseModule } from "es-module-lexer/js";

type Files = ReadonlyMap<string, Uint8Array>;
type Lock = any;
function comparePaths(left: string, right: string): number { return left.localeCompare(right); }
function decode(value: Uint8Array): string { return new TextDecoder().decode(value); }
function canonicalBytes(value: unknown): Uint8Array<ArrayBuffer> { return new TextEncoder().encode(JSON.stringify(value)); }
async function sha256(bytes: Uint8Array): Promise<string> { const d=await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)); return [...new Uint8Array(d)].map(b=>b.toString(16).padStart(2,'0')).join(''); }
async function fingerprint(bytes: Uint8Array){ return { size: bytes.byteLength, sha256: await sha256(bytes) }; }
async function sequence<T>(items: Iterable<T>, run:(item:T)=>Promise<void>){ for(const item of items) await run(item); }
const pkgm = create({});
function linkModule(source: string, addresses: ReadonlyMap<string, string>): string {
  const [imports] = parseModule(source);
  const [effect] = pkgm.step({ type: 'link', request: JSON.stringify({ source, addresses: Object.fromEntries(addresses), imports: imports.map((item:any) => ({ kind: item.type, specifier: item.type === 'import-meta' ? '' : item.specifier, start: item.start, end: item.end })) }) } as never);
  if((effect as any)?.type === 'failed') throw new Error((effect as any).error);
  if((effect as any)?.type !== 'linked') throw new Error('PKGM_NO_LINK');
  return (effect as any).result;
}
import type { Archive, ModuleFile, Executable } from "~/usr/lib/runtime/executable";
import { bundle } from "./pkgm";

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

      const hash = await compile(item.id, bytes, services);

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
