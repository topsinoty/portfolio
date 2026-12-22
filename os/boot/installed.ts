import { parse as parseModule } from "es-module-lexer/js";
import { checked, decode } from "~/usr/lib/runtime/core";
import { linkModule } from "~/usr/lib/runtime/compile";
import { unpack } from "~/usr/lib/runtime/packages";
import { archivePath, parseApp } from "~/usr/lib/runtime/apps";

type Linker = Readonly<{
  file(path: string): Promise<Uint8Array>;
  services: Readonly<Record<string, string>>;
  url(hash: string): Promise<string>;
}>;

function dataUrl(text: string) {
  return `data:text/javascript,${encodeURIComponent(text)}`;
}

export async function installedModule(path: string, linker: Linker) {
  const { entry } = parseApp(decode(await linker.file(path)));
  const bytes = await checked(await linker.file(archivePath(path)), entry);
  const module = unpack(bytes).get(entry.entry);

  if (!module) {
    throw new Error(`MISSING_FILE: ${entry.entry}`);
  }

  const text = decode(module);
  const [imports] = parseModule(text);

  const addresses = await Promise.all(
    imports.flatMap((item) => {
      const specifier = item.specifier ?? "";
      const hash = linker.services[specifier];

      return hash === undefined
        ? []
        : [(async (): Promise<[string, string]> => [specifier, await linker.url(hash)])()];
    }),
  );

  return {
    size: entry.size,
    target: dataUrl(linkModule(text, new Map(addresses))),
  };
}
