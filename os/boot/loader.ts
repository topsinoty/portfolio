import { executable, record } from "~/boot/schema";
import * as z from "zod/mini";
import type { Source } from "~/boot/types";
import { checked, decode } from "~/usr/lib/runtime/core";
import { pkgm } from "~/usr/lib/runtime/pkgm";
import type {
  Archive,
  Executable,
  LoadedModule,
  ModuleFile,
  Image,
} from "~/usr/lib/runtime/executable";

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
  const cache = new Map<string, Promise<LoadedModule>>();

  async function load(item: ModuleFile) {
    const data = await checked(await source.read(item), item);
    const parsed = record.parse(JSON.parse(decode(data)));

    const { allowed } = pkgm(
      {
        checkImports: {
          declared: [...item.imports],
          actual: [...parsed.imports],
        },
      },
      "importsAllowed",
    );

    if (!allowed) {
      throw new Error("INVALID_IMPORT");
    }

    return {
      source: parsed,
      size: data.byteLength,
    };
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

    const modules = new Map<string, LoadedModule>();

    await Promise.all(
      plan.modules.map(async (key) => {
        const item = available.get(key);

        if (!item) {
          throw new Error(`UNRESOLVED_MODULE: ${key}`);
        }

        const bytes = cache.get(key) ?? source.report(item, () => load(item));

        cache.set(key, bytes);

        try {
          modules.set(key, await bytes);
        } catch (error) {
          cache.delete(key);
          throw error;
        }
      }),
    );

    return {
      ...plan.executable,
      modules,
    };
  };
}
