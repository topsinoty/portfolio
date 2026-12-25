import * as z from "zod/mini";
import { decode, encode, readResponse } from "~/lib/runtime/core";
import { call, type ProgramContext } from "~/lib/host";
import { acceptRelease, pkgm, type Descriptor, type Source } from "~/lib/runtime/pkgm";
import { transpile } from "~/lib/runtime/transpile";

export interface PackageIO {
  download(address: string): Promise<Response>;
  interfaces(): Promise<Array<[string, string]>>;
}

export async function checkPackage(
  item: Descriptor,
  wasm: Uint8Array,
  io: PackageIO,
): Promise<void> {
  const request = {
    id: item.id,
    bytes: wasm,
    interfaces: await io.interfaces(),
    provides: [...item.provides],
    granted: [...(item.requires ?? []), ...(item.uses ?? [])],
  };

  pkgm({ tag: "check", val: request }, "checked");
}

export async function fetchPackage(source: Source, address: string, io: PackageIO, id?: string) {
  const text = decode(await readResponse(await io.download(address)));
  const entry = acceptRelease(source, text, id);
  const wasm = await readResponse(await io.download(entry.url));

  await checkPackage(entry, wasm, io);

  return { entry, wasm };
}

export function runnable(wasm: Uint8Array): Uint8Array {
  return encode(transpile(wasm));
}

const downloaded = z.object({ status: z.int(), body: z.instanceof(Uint8Array) });

export function contextIO(context: ProgramContext): PackageIO {
  const folder = "/share/interfaces";

  return {
    async download(url) {
      const { status, body } = downloaded.parse(
        await call(context, "packages@1", "download", { url }),
      );

      return new Response(body, { status });
    },
    async interfaces() {
      const entries = await context.fs.list(folder);

      return Promise.all(
        entries
          .filter(({ name }) => name.endsWith(".wit"))
          .map(async ({ name }): Promise<[string, string]> => [
            name,
            decode(await context.fs.read(`${folder}/${name}`)),
          ]),
      );
    },
  };
}
