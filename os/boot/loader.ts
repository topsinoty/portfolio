import * as z from "zod/mini";
import { checked, decode, type Fingerprint } from "../../packages/core/src/index.ts";
import type { Archive, LoadedModule, ModuleFile, Image } from "../usr/lib/runtime/executable.ts";

const name = z.string();
const names = z.array(name);

const liveExport = z.tuple([name, z.boolean()]);
const reexport = z.tuple([name, name]);

const record = z.object({
  imports: names,
  exports: names,
  reexports: names,
  __syncModuleProgram__: name,
  __liveExportMap__: z.record(name, liveExport),
  __fixedExportMap__: z.record(name, z.tuple([name])),
  __reexportMap__: z.record(name, z.array(reexport)),
  __needsImport__: z.literal(false),
  __needsImportMeta__: z.boolean(),
});

type Source = Readonly<{
  read(file: Fingerprint): Promise<Uint8Array>;
  report(file: ModuleFile, load: () => Promise<LoadedModule>): Promise<LoadedModule>;
}>;

export function createLoader(archive: Archive, source: Source) {
  const available = new Map(archive.modules.map((item) => [item.sha256, item]));
  const cache = new Map<string, Promise<LoadedModule>>();

  async function load(item: ModuleFile) {
    const data = await checked(await source.read(item), item);
    const parsed = record.parse(JSON.parse(decode(data)));

    if (parsed.imports.some((key) => !item.imports.includes(key))) {
      throw new Error("INVALID_IMPORT");
    }

    return {
      source: parsed,
      size: data.byteLength,
    };
  }

  return async (path: string): Promise<Image> => {
    const executable = Object.hasOwn(archive.paths, path) ? archive.paths[path] : undefined;

    if (!executable) {
      throw new Error(`NOT_EXECUTABLE: ${path}`);
    }

    const modules = new Map<string, LoadedModule>();
    const pending = new Set<string>();

    async function add(key: string): Promise<void> {
      if (pending.has(key)) {
        return;
      }

      pending.add(key);
      const item = available.get(key);

      if (!item) {
        throw new Error(`UNRESOLVED_MODULE: ${key}`);
      }

      const bytes = cache.get(key) ?? source.report(item, () => load(item));

      cache.set(key, bytes);

      try {
        const [loaded] = await Promise.all([
          bytes,
          ...item.imports.map(async (dependency) => add(dependency)),
        ]);

        modules.set(key, loaded);
      } catch (error) {
        cache.delete(key);
        throw error;
      }
    }

    await add(executable.entry);

    if (executable.target) {
      await add(executable.target);
    }

    return {
      ...executable,
      modules,
    };
  };
}
