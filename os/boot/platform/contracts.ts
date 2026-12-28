import * as z from "zod/mini";
import { bundle, names } from "~/boot/platform/codec";

const catalog = z.array(z.object({ interface: z.string() }));

export async function contracts(read: (path: string) => Promise<string>) {
  const entries = catalog.parse(JSON.parse(await read("catalog.json")));
  const loaded = entries.map(async (entry) => {
    const name = entry.interface.split("/", 2)[1] ?? "";
    const found = bundle.parse(JSON.parse(await read(`bundles/${name}.json`)));

    return [entry.interface, found] satisfies [string, z.infer<typeof bundle>];
  });

  return {
    bundles: Object.fromEntries(await Promise.all(loaded)),
    names: names.parse(JSON.parse(await read("names.json"))),
  };
}
