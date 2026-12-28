import * as z from "zod/mini";
import { bundle, names } from "~/boot/platform/codec";

const catalog = z.array(z.object({ interface: z.string() }));

function decoded(data: Uint8Array): unknown {
  return JSON.parse(new TextDecoder().decode(data));
}

export async function contracts(read: (path: string) => Promise<Uint8Array>) {
  const source = await read("catalog.json");
  const entries = catalog.parse(decoded(source));
  const releases = await Promise.all(
    entries.map(async (entry) => {
      const name = entry.interface.split("/", 2)[1] ?? "";

      return { alias: entry.interface, data: await read(`bundles/${name}.json`) };
    }),
  );
  const shapes = releases.map(({ alias, data }): [string, z.infer<typeof bundle>] => [
    alias,
    bundle.parse(decoded(data)),
  ]);

  return {
    trusted: { catalog: source, bundles: releases.map(({ data }) => data) },
    bundles: Object.fromEntries(shapes),
    names: names.parse(decoded(await read("names.json"))),
  };
}
