import type { Base, IndexedFile } from "~/usr/lib/runtime/filesystem/types";
import type { Files } from "~/usr/lib/runtime/core";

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
