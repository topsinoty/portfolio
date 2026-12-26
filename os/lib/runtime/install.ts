import { parse } from "smol-toml";
import * as z from "zod/mini";
import { decode, encode, readResponse } from "~/lib/runtime/core";
import { call, type ProgramContext } from "~/lib/host";
import { acceptRelease, pkgm, type CatalogEntry, type Source } from "~/lib/runtime/pkgm";
import { transpile } from "~/lib/runtime/transpile";

export type Interfaces = Array<[string, string]>;

export interface PackageIO {
  download(address: string): Promise<Response>;
  system(): Promise<Interfaces>;
  interfaces(except?: string): Promise<Interfaces>;
}

type Checked = Pick<CatalogEntry, "id" | "provides" | "requires" | "uses" | "wit">;

export function interfaceName(path: string) {
  return (path.split("/").at(-1) ?? path).replace(".wit", "");
}

export async function checkPackage(item: Checked, wasm: Uint8Array, io: PackageIO) {
  const request = {
    id: item.id,
    bytes: wasm,
    interfaces: await io.interfaces(item.id),
    brought: [...(item.wit ?? [])],
    provides: [...item.provides],
    granted: [...(item.requires ?? []), ...(item.uses ?? [])],
  };

  pkgm({ tag: "check", val: request }, "checked");
}

async function text(io: PackageIO, address: string) {
  return decode(await readResponse(await io.download(address)));
}

export async function fetchPackage(source: Source, address: string, io: PackageIO, id?: string) {
  const known = await io.system();
  const { entry, fetch } = acceptRelease({
    source,
    address,
    record: parse(await text(io, address)),
    available: known.map(([path]) => interfaceName(path)),
    id,
  });
  const brought = await Promise.all(
    fetch.map(async ([name, url]): Promise<[string, string]> => [name, await text(io, url)]),
  );
  const fetched = { ...entry, ...(brought.length > 0 && { wit: brought }) };
  const wasm = await readResponse(await io.download(entry.url));

  await checkPackage(fetched, wasm, io);

  return { entry: fetched, wasm };
}

export function runnable(wasm: Uint8Array): Uint8Array {
  return encode(transpile(wasm));
}

const downloaded = z.object({ status: z.int(), body: z.instanceof(Uint8Array) });

export function contextIO(
  context: ProgramContext,
  installed: (except?: string) => Promise<Interfaces>,
): PackageIO {
  const folder = "/share/interfaces";

  async function system() {
    const entries = await context.fs.list(folder);

    return Promise.all(
      entries
        .filter(({ name }) => name.endsWith(".wit"))
        .map(async ({ name }): Promise<[string, string]> => [
          name,
          decode(await context.fs.read(`${folder}/${name}`)),
        ]),
    );
  }

  return {
    system,
    async download(url) {
      const { status, body } = downloaded.parse(
        await call(context, "packages@1", "download", { url }),
      );

      return new Response(body, { status });
    },
    async interfaces(except) {
      return [...(await system()), ...(await installed(except))];
    },
  };
}
