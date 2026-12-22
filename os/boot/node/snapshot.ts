import { readdir, readFile, realpath } from "node:fs/promises";
import paths from "node:path";
import { isFilePath } from "~/usr/lib/runtime/core";

export async function folder(directory: string): Promise<Map<string, Uint8Array>> {
  const root = await realpath(directory);

  const entries = await readdir(root, {
    recursive: true,
    withFileTypes: true,
  });

  for (const entry of entries) {
    const file = paths.join(entry.parentPath, entry.name);
    const name = `/${paths.relative(root, file).split(paths.sep).join("/")}`;

    if (!isFilePath(name) || !(entry.isDirectory() || entry.isFile())) {
      throw new Error(`Unsupported entry: ${name}`);
    }
  }

  const files = entries.filter((entry) => entry.isFile());

  const snapshot = await Promise.all(
    files.map(async (entry): Promise<[string, Uint8Array]> => {
      const file = paths.join(entry.parentPath, entry.name);
      const name = `/${paths.relative(root, file).split(paths.sep).join("/")}`;

      if ((await realpath(file)) !== file) {
        throw new Error("NOT_FOUND");
      }

      return [name, new Uint8Array(await readFile(file))];
    }),
  );

  return new Map(snapshot);
}

export { siteInputs } from "~/usr/lib/site/inputs";
