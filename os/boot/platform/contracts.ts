import * as z from "zod/mini";
import { bundle, names } from "~/boot/platform/codec";
import { contract } from "~/boot/platform/settings";

const catalog = z.array(z.extend(contract, { interface: z.string() }));

function decoded(data: Uint8Array): unknown {
  return JSON.parse(new TextDecoder().decode(data));
}

export async function contracts(read: (path: string) => Promise<Uint8Array>) {
  const entries = catalog.parse(decoded(await read("catalog.json")));
  const releases = await Promise.all(
    entries.map(async ({ interface: alias, ...release }) => {
      const name = alias.split("/", 2)[1] ?? "";

      return { contract: release, interface: alias, bundle: await read(`bundles/${name}.json`) };
    }),
  );
  const shapes = releases.map((release): [string, z.infer<typeof bundle>] => [
    release.interface,
    bundle.parse(decoded(release.bundle)),
  ]);

  return {
    releases,
    bundles: Object.fromEntries(shapes),
    names: names.parse(decoded(await read("names.json"))),
  };
}
