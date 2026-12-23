import { readFile } from "node:fs/promises";
import { transpiler, transpilerFiles } from "~/lib/runtime/transpile";

export async function nodeTranspiler() {
  const files = await Promise.all(
    transpilerFiles.map(async (name): Promise<[string, Uint8Array<ArrayBuffer>]> => [
      name,
      await readFile(
        new URL(import.meta.resolve(`@bytecodealliance/jco-transpile/vendor/${name}`)),
      ),
    ]),
  );

  return transpiler(new Map(files));
}
