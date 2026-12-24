import { executable } from "~/boot/schema";
import * as z from "zod/mini";
import type { Source } from "~/boot/types";
import { decode } from "~/lib/runtime/core";
import { linkModule } from "~/lib/runtime/compile";
import { pkgm } from "~/lib/runtime/pkgm";
import type { Archive, ModuleFile, Image } from "~/lib/runtime/executable";
import { parse as parseModule } from "es-module-lexer/js";
import { appHost, modulePath } from "~/lib/runtime/apps";

const planSchema = z.object({
  executable,
  modules: z.array(z.string()),
});

function step(request: object) {
  const result = pkgm(
    {
      tag: "module-plan",
      val: JSON.stringify(request),
    },
    "module-plan",
  );

  return planSchema.parse(JSON.parse(result));
}

function dataUrl(text: string) {
  return `data:text/javascript,${encodeURIComponent(text)}`;
}

export function createLoader(archive: Archive, source: Source) {
  const available = new Map(archive.modules.map((item) => [item.label, item]));
  const urls = new Map<string, Promise<string>>();

  async function read(item: ModuleFile) {
    return decode(await source.read(item));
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

  async function load(path: string): Promise<Image> {
    if (archive.paths[path] === undefined) {
      throw new Error(`UNKNOWN_PROGRAM: ${path}`);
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
  }

  return async (path: string): Promise<Image> => {
    if (archive.paths[path] !== undefined) {
      return load(path);
    }

    const [host, bytes] = await Promise.all([load(appHost), source.file(modulePath(path))]);
    const text = decode(bytes);
    const [imports] = parseModule(text);

    const addresses = await Promise.all(
      imports.flatMap((item) => {
        const specifier = item.specifier ?? "";
        const label = archive.services[specifier];

        return label === undefined
          ? []
          : [(async (): Promise<[string, string]> => [specifier, await url(label, new Set())])()];
      }),
    );

    return {
      ...host,
      size: host.size + bytes.byteLength,
      target: dataUrl(linkModule(text, new Map(addresses))),
    };
  };
}
