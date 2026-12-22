import { executable } from "~/boot/schema";
import * as z from "zod/mini";
import type { Source } from "~/boot/types";
import { checked, decode } from "~/usr/lib/runtime/core";
import { linkModule } from "~/usr/lib/runtime/compile";
import { pkgm } from "~/usr/lib/runtime/pkgm";
import type { Archive, Executable, ModuleFile, Image } from "~/usr/lib/runtime/executable";

const planSchema = z.object({
  executable,
  modules: z.array(z.string()),
});

function step(request: object) {
  const { result } = pkgm({ modulePlan: { request: JSON.stringify(request) } }, "modulePlan");

  return planSchema.parse(JSON.parse(result));
}

export function createLoader(
  archive: Archive,
  source: Source,
  installed: (
    path: string,
  ) => Readonly<{ executable: Executable; module: ModuleFile }> | undefined = () => undefined,
) {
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

        return `data:text/javascript,${encodeURIComponent(linkModule(text, addresses))}`;
      } catch (error) {
        urls.delete(key);
        throw error;
      }
    }

    const linked = link(item);

    urls.set(key, linked);

    return linked;
  }

  return async (path: string): Promise<Image> => {
    const app = installed(path);

    if (app) {
      available.set(app.module.sha256, app.module);
    }

    const plan = step({
      path,
      paths: app ? { [path]: app.executable } : archive.paths,
      modules: available.values().toArray(),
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
