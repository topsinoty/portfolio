import { parse } from "smol-toml";
import * as z from "zod/mini";
import { fetchPackage, type PackageIO } from "~/lib/runtime/install";
import { parseMetadata, pkgm, type Descriptor } from "~/lib/runtime/pkgm";

export const lockFolder = "/var/lib/pkgm";

export type Resolution = "pinned" | "lock" | "update";

export type Local = [Descriptor, Array<[string, string]>];

export type LockInput = Readonly<{
  packages: string;
  meta: string;
  resolution: Resolution;
  local?: ReadonlyArray<Local>;
}>;

const fetches = z.array(z.object({ id: z.string(), address: z.string() }));
const files = z.array(z.tuple([z.string(), z.string()]));
const meta = z.object({ packages: z.array(z.unknown()) });

export async function lockPackages(input: LockInput, io: PackageIO) {
  const packages: unknown = parse(input.packages);
  const sources = new Map(parseMetadata("packages", packages).sources);
  const plan = {
    packages,
    catalog: meta.parse(JSON.parse(input.meta)).packages,
    resolution: input.resolution,
  };
  const planned = pkgm({ tag: "lock-fetches", val: JSON.stringify(plan) }, "lock-fetches");
  const wanted = fetches.parse(JSON.parse(planned));
  const fetched = await Promise.all(
    wanted.map(async ({ id, address }) => {
      const source = sources.get(id);

      if (!source) {
        throw new Error(`MISSING_SOURCE: ${id}`);
      }

      return fetchPackage(source.val, address, io, id);
    }),
  );
  const request = { ...plan, local: input.local, fetched: fetched.map(({ entry }) => entry) };
  const locked = pkgm({ tag: "lock", val: JSON.stringify(request) }, "locked");

  return {
    files: new Map(
      files.parse(JSON.parse(locked)).map(([name, text]) => [`${lockFolder}/${name}`, text]),
    ),
    fetched: new Map(fetched.map(({ entry, wasm }) => [entry.id, wasm])),
  };
}
