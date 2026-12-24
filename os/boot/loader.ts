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

export class Loader {
  readonly #archive: Archive;
  readonly #source: Source;
  readonly #available: ReadonlyMap<string, ModuleFile>;
  readonly #urls = new Map<string, Promise<string>>();

  readonly load = async (path: string): Promise<Image> => {
    if (this.#archive.paths[path] !== undefined) {
      return this.#archived(path);
    }

    const [host, bytes] = await Promise.all([
      this.#archived(appHost),
      this.#source.file(modulePath(path)),
    ]);

    const text = decode(bytes);
    const [imports] = parseModule(text);

    const addresses = await Promise.all(
      imports.flatMap((item) => {
        const specifier = item.specifier ?? "";
        const label = this.#archive.services[specifier];

        return label === undefined
          ? []
          : [
              (async (): Promise<[string, string]> => [
                specifier,
                await this.#url(label, new Set()),
              ])(),
            ];
      }),
    );

    return {
      ...host,
      size: host.size + bytes.byteLength,
      target: dataUrl(linkModule(text, new Map(addresses))),
    };
  };

  constructor(archive: Archive, source: Source) {
    this.#archive = archive;
    this.#source = source;
    this.#available = new Map(archive.modules.map((item) => [item.label, item]));
  }

  #url(key: string, linking: ReadonlySet<string>): Promise<string> {
    const item = this.#available.get(key);

    if (!item || linking.has(key)) {
      throw new Error(`UNRESOLVED_MODULE: ${key}`);
    }

    const known = this.#urls.get(key);

    if (known) {
      return known;
    }

    const next = new Set([...linking, key]);

    const link = async (file: ModuleFile): Promise<string> => {
      try {
        const text = await this.#source.report(file, async () =>
          decode(await this.#source.read(file)),
        );

        const addresses = new Map(
          await Promise.all(
            file.imports.map(async (name): Promise<[string, string]> => [
              name,
              await this.#url(name, next),
            ]),
          ),
        );

        return dataUrl(linkModule(text, addresses));
      } catch (error) {
        this.#urls.delete(key);
        throw error;
      }
    };

    const linked = link(item);

    this.#urls.set(key, linked);

    return linked;
  }

  async #archived(path: string): Promise<Image> {
    if (this.#archive.paths[path] === undefined) {
      throw new Error(`UNKNOWN_PROGRAM: ${path}`);
    }

    const plan = step({
      path,
      paths: this.#archive.paths,
      modules: this.#archive.modules,
    });

    const size = plan.modules.reduce(
      (total, key) => total + (this.#available.get(key)?.size ?? 0),
      0,
    );

    const { entry, target } = plan.executable;

    return {
      size,
      entry: await this.#url(entry, new Set()),
      ...(target !== undefined && { target: await this.#url(target, new Set()) }),
    };
  }
}
