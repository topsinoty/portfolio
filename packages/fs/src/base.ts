import { readChecked, type Files, type Fingerprint } from "../../foundation/src/index.ts";
import type { Base, IndexedFile } from "./types.ts";

export function memoryBase(files: Files, directories: ReadonlyArray<string> = []): Base {
  const data = new Map<string, Uint8Array>();
  const index: Array<IndexedFile> = [];

  for (const [path, value] of files) {
    data.set(path, new Uint8Array(value));

    index.push({
      path,
      size: value.byteLength,
    });
  }

  return {
    index,
    directories: [...directories],
    read(path) {
      const value = data.get(path);

      return value
        ? Promise.resolve(new Uint8Array(value))
        : Promise.reject(new Error("NOT_FOUND"));
    },
  };
}

interface RemoteFile extends IndexedFile, Fingerprint {}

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
