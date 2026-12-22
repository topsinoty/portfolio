import { executable, record } from "~/boot/schema";
import * as z from "zod/mini";
import type { Source } from "~/boot/types";
import { checked, decode } from "~/usr/lib/runtime/core";
import { create } from "@packages/pkgm/build/index.js";
import type { Archive, LoadedModule, ModuleFile, Image } from "~/usr/lib/runtime/executable";

const planSchema = z.object({
  executable,
  modules: z.array(z.string()),
});

function step(request: object) {
  const instance = create({});

  const [effect] = instance.step({
    type: "modulePlan",
    request: JSON.stringify(request),
  });

  if (effect?.type === "failed") {
    throw new Error(effect.error);
  }

  if (effect?.type !== "modulePlan") {
    throw new Error("PKGM_NO_MODULE_PLAN");
  }

  return planSchema.parse(JSON.parse(effect.result));
}

export function createLoader(archive: Archive, source: Source) {
  const available = new Map(archive.modules.map((item) => [item.sha256, item]));
  const cache = new Map<string, Promise<LoadedModule>>();

  async function load(item: ModuleFile) {
    const data = await checked(await source.read(item), item);
    const parsed = record.parse(JSON.parse(decode(data)));
    const instance = create({});

    const [effect] = instance.step({
      type: "checkImports",
      declared: [...item.imports],
      actual: [...parsed.imports],
    });

    if (effect?.type !== "importsAllowed" || !effect.allowed) {
      throw new Error("INVALID_IMPORT");
    }

    return {
      source: parsed,
      size: data.byteLength,
    };
  }

  return async (path: string): Promise<Image> => {
    const plan = step({
      path,
      paths: archive.paths,
      modules: archive.modules,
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
