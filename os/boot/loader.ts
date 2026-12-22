import { executable } from "~/boot/schema";
import * as z from "zod/mini";
import type { Source } from "~/boot/types";
import { parse as parseModule } from "es-module-lexer/js";
import { checked, decode } from "~/usr/lib/runtime/core";
import { linkModule } from "~/usr/lib/runtime/compile";
import { pkgm } from "~/usr/lib/runtime/pkgm";
import { unpack } from "~/usr/lib/runtime/packages";
import type { Archive, ModuleFile, Image } from "~/usr/lib/runtime/executable";

const appRecord = z.object({
  archive: z.string(),
  sha256: z.string(),
  size: z.int(),
  entry: z.string(),
});

const planSchema = z.object({
  executable,
  modules: z.array(z.string()),
});

function step(request: object) {
  const { result } = pkgm({ modulePlan: { request: JSON.stringify(request) } }, "modulePlan");

  return planSchema.parse(JSON.parse(result));
}

function dataUrl(text: string) {
  return `data:text/javascript,${encodeURIComponent(text)}`;
}

export function createLoader(archive: Archive, source: Source) {
  const available = new Map(archive.modules.map((item) => [item.sha256, item]));
  const urls = new Map<string, Promise<string>>();

  async function read(item: ModuleFile) {
    return decode(await checked(await source.read(item), item));
  }

  function url(key: string, linking: ReadonlySet<string>): Promise<string> {
    const item = available.get(key);

    if (!item || linking.has(key)) {
      throw new Error(`UNRESOLVED_MODULE: ${key}`);
    }

    const known = urls.get(key);

    if (known) {
      return known;
    }

    const next = new Set([...linking, key]);

    async function link(file: ModuleFile): Promise<string> {
      try {
        const text = await source.report(file, () => read(file));

        const addresses = new Map(
          await Promise.all(
            file.imports.map(async (name): Promise<[string, string]> => [
              name,
              await url(name, next),
            ]),
          ),
        );

        return dataUrl(linkModule(text, addresses));
      } catch (error) {
        urls.delete(key);
        throw error;
      }
    }

    const linked = link(item);

    urls.set(key, linked);

    return linked;
  }

  async function app(path: string): Promise<Image> {
    const text = decode(await source.file(path));
    const record = appRecord.parse(JSON.parse(text));
    const files = unpack(await checked(await source.file(record.archive), record));
    const bytes = files.get(record.entry);

    if (!bytes) {
      throw new Error(`MISSING_FILE: ${record.entry}`);
    }

    const module = decode(bytes);
    const [found] = parseModule(module);

    const addresses = new Map(
      await Promise.all(
        found.flatMap((item) => {
          const specifier = item.specifier ?? "";
          const hash = archive.services[specifier];

          return hash === undefined
            ? []
            : [(async (): Promise<[string, string]> => [specifier, await url(hash, new Set())])()];
        }),
      ),
    );

    const entry = archive.adapters["app"] ?? "";

    return {
      size: record.size,
      entry: await url(entry, new Set()),
      target: dataUrl(linkModule(module, addresses)),
    };
  }

  return async (path: string): Promise<Image> => {
    if (archive.paths[path] === undefined) {
      return app(path);
    }

    const plan = step({
      path,
      paths: archive.paths,
      modules: archive.modules,
    });

    const size = plan.modules.reduce((total, key) => total + (available.get(key)?.size ?? 0), 0);
    const { entry, target } = plan.executable;

    return {
      size,
      entry: await url(entry, new Set()),
      ...(target !== undefined && { target: await url(target, new Set()) }),
    };
  };
}
