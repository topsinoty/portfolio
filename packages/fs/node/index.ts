import { readdir, readFile, realpath, stat } from "node:fs/promises";
import paths from "node:path";
import { comparePaths, isFilePath } from "../../foundation/src/index.ts";
import { createOverlay, type FsAdapter, type IndexedFile } from "../src/index.ts";

export async function nodeFs(directory: string): Promise<FsAdapter> {
  const root = await realpath(directory);

  const entries = await readdir(root, {
    recursive: true,
    withFileTypes: true,
  });

  const directories: Array<string> = [];
  const files = new Map<string, string>();

  for (const entry of entries) {
    const path = paths.join(entry.parentPath, entry.name);
    const name = `/${paths.relative(root, path).split(paths.sep).join("/")}`;

    if (!isFilePath(name) || !(entry.isFile() || entry.isDirectory())) {
      throw new Error(`Unsupported entry: ${name}`);
    }

    if (entry.isDirectory()) {
      directories.push(name);
    } else {
      files.set(name, path);
    }
  }

  const names = files.keys().toArray().toSorted(comparePaths);

  async function physical(path: string): Promise<string> {
    const file = files.get(path);

    if (!file || (await realpath(file)) !== file) {
      throw new Error("NOT_FOUND");
    }

    return file;
  }

  const index = await Promise.all(
    names.map(async (path): Promise<IndexedFile> => {
      const file = await physical(path);
      const { size } = await stat(file);

      return {
        path,
        size,
      };
    }),
  );

  return createOverlay(
    {
      index,
      directories,
      async read(path) {
        const file = await physical(path);

        return readFile(file);
      },
    },
    {
      backend: "node",
      readOnly: true,
    },
  );
}
