import { decode } from "~/usr/lib/runtime/core";
import type { FileSystem } from "~/usr/lib/runtime/filesystem";
import { missing } from "~/usr/lib/runtime/filesystem/missing";

export async function readText(fs: FileSystem, path: string) {
  return (await fs.stat(path)) === missing ? undefined : decode(await fs.read(path));
}

export async function readSources(fs: FileSystem, paths: ReadonlyArray<string>) {
  const found = await Promise.all(
    paths.map(async (path) => {
      const text = await readText(fs, path);

      return text === undefined
        ? []
        : [
            {
              path,
              text,
            },
          ];
    }),
  );

  return found.flat();
}
