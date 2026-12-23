import { parse as parseModule } from "es-module-lexer/js";
import { checked, decode } from "~/lib/runtime/core";
import { linkModule } from "~/lib/runtime/compile";
import { modulePath, parseApp } from "~/lib/runtime/apps";

type Linker = Readonly<{
  file(path: string): Promise<Uint8Array>;
  services: Readonly<Record<string, string>>;
  url(hash: string): Promise<string>;
}>;

function dataUrl(text: string) {
  return `data:text/javascript,${encodeURIComponent(text)}`;
}

export async function installedModule(path: string, linker: Linker) {
  const { module } = parseApp(decode(await linker.file(path)));
  const stored = await linker.file(modulePath(path));
  const text = decode(await checked(stored, module));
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
    size: module.size,
    target: dataUrl(linkModule(text, new Map(addresses))),
  };
}
