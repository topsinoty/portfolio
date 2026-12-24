import { readResponse } from "~/lib/runtime/core";
import type { Base, IndexedFile } from "~/lib/runtime/filesystem";

export function httpBase(
  files: ReadonlyArray<IndexedFile>,
  fetchFile: (path: string) => Promise<Response>,
): Base {
  const paths = new Set(files.map((file) => file.path));
  const cache = new Map<string, Promise<Uint8Array>>();

  async function load(path: string): Promise<Uint8Array> {
    if (!paths.has(path)) {
      throw new Error("NOT_FOUND");
    }

    return readResponse(await fetchFile(path));
  }

  return {
    index: files,
    async read(path) {
      const promise = cache.get(path) ?? load(path);

      cache.set(path, promise);

      try {
        return new Uint8Array(await promise);
      } catch (error) {
        cache.delete(path);
        throw error;
      }
    },
  };
}
