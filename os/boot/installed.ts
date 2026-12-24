import { parse as parseModule } from "es-module-lexer/js";
import { decode } from "~/lib/runtime/core";
import { linkModule } from "~/lib/runtime/compile";
import { modulePath, parseApp } from "~/lib/runtime/apps";

type Linker = Readonly<{
  file(path: string): Promise<Uint8Array>;
  services: Readonly<Record<string, string>>;
  url(label: string): Promise<string>;
}>;

function dataUrl(text: string) {
  return `data:text/javascript,${encodeURIComponent(text)}`;
}

export async function installedModule(path: string, linker: Linker) {
  const { module } = parseApp(decode(await linker.file(path)));
  const text = decode(await linker.file(modulePath(path)));
  const [imports] = parseModule(text);

  const addresses = await Promise.all(
    imports.flatMap((item) => {
      const specifier = item.specifier ?? "";
      const label = linker.services[specifier];

      return label === undefined
        ? []
        : [(async (): Promise<[string, string]> => [specifier, await linker.url(label)])()];
    }),
  );

  return {
    size: module.size,
    target: dataUrl(linkModule(text, new Map(addresses))),
  };
}
