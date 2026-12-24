import { check } from "@packages/checker";
import * as z from "zod/mini";
import { decode, encode, readResponse } from "~/lib/runtime/core";
import { call, type ProgramContext } from "~/lib/program";
import {
  componentModule,
  transpiler,
  transpilerFiles,
  transpilerFolder,
  type Transpiler,
} from "~/lib/runtime/transpile";
import { acceptRelease, type Descriptor, type Source } from "~/lib/runtime/pkgm";

export interface PackageIO {
  download(address: string): Promise<Response>;
  interfaces(): Promise<Array<[string, string]>>;
  transpiler(): Promise<Transpiler>;
}

export async function checkPackage(
  item: Descriptor,
  wasm: Uint8Array,
  io: PackageIO,
): Promise<void> {
  const request = {
    bytes: wasm,
    interfaces: await io.interfaces(),
    provides: [...item.provides],
    granted: [...(item.requires ?? []), ...(item.uses ?? [])],
  };

  const [effect] = check.Instance.create().step({
    tag: "check",
    val: request,
  });

  if (effect?.tag !== "checked") {
    throw new Error(`${item.id}: ${effect?.tag === "refused" ? effect.val : "NOT_CHECKED"}`);
  }
}

export async function fetchPackage(source: Source, address: string, io: PackageIO, id?: string) {
  const text = decode(await readResponse(await io.download(address)));
  const entry = acceptRelease(source, text, id);
  const wasm = await readResponse(await io.download(entry.url));

  await checkPackage(entry, wasm, io);

  return {
    entry,
    wasm,
  };
}

export async function runnable(
  wasm: Uint8Array,
  io: Pick<PackageIO, "transpiler">,
): Promise<Uint8Array> {
  return encode(componentModule(await io.transpiler(), wasm));
}

const downloaded = z.object({
  status: z.int(),
  body: z.instanceof(Uint8Array),
});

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
    async transpiler() {
      context.stdout.write("Preparing the installer\n");

      const files = await Promise.all(
        transpilerFiles.map(async (name): Promise<[string, Uint8Array<ArrayBuffer>]> => [
          name,
          new Uint8Array(await context.fs.read(`${transpilerFolder}/${name}`)),
        ]),
      );

      return transpiler(new Map(files));
    },
  };
}
