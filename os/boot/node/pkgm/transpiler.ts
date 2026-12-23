import { readFile } from "node:fs/promises";
import { transpiler, transpilerFiles, type Transpiler } from "~/lib/runtime/transpile";

export async function transpilerBytes() {
  const files = await Promise.all(
    transpilerFiles.map(async (name): Promise<[string, Uint8Array<ArrayBuffer>]> => [
      name,
      await readFile(
        new URL(import.meta.resolve(`@bytecodealliance/jco-transpile/vendor/${name}`)),
      ),
    ]),
  );

  return new Map(files);
}

const loaded = new Map<string, Promise<Transpiler>>();

async function load() {
  return transpiler(await transpilerBytes());
}

export async function nodeTranspiler(): Promise<Transpiler> {
  const known = loaded.get("tools") ?? load();

  loaded.set("tools", known);

  return known;
}
