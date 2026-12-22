import { readChecked } from "~/usr/lib/runtime/core";
import type { Base } from "~/usr/lib/runtime/filesystem";
import type { RemoteFile } from "~/boot/workspace/types";

export function httpBase(
  files: ReadonlyArray<RemoteFile>,
  fetchFile: (path: string) => Promise<Response>,
): Base {
  const records = new Map(files.map((file) => [file.path, { ...file }]));
  const cache = new Map<string, Promise<Uint8Array>>();

  async function load(path: string): Promise<Uint8Array> {
    const record = records.get(path);

    if (!record) {
      throw new Error("NOT_FOUND");
    }

    const response = await fetchFile(path);

    return readChecked(response, record);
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
