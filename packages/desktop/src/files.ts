import type { FileSystem } from "../../fs/src/index.ts";

const limit = 2000;

interface Found {
  readonly path: string;
  readonly type: "directory" | "file";
}

function join(directory: string, name: string) {
  return directory === "/" ? `/${name}` : `${directory}/${name}`;
}

async function listed(fs: FileSystem, directory: string): Promise<Array<Found>> {
  try {
    const entries = await fs.list(directory);

    return entries.map((entry) => ({
      path: join(directory, entry.name),
      type: entry.type,
    }));
  } catch {
    return [];
  }
}

export async function walkFiles(
  fs: FileSystem,
  roots: ReadonlyArray<string>,
  isHidden: (path: string) => boolean,
  counted = 0,
): Promise<Array<string>> {
  if (roots.length === 0 || counted >= limit) {
    return [];
  }

  const levels = await Promise.all(roots.map(async (directory) => listed(fs, directory)));
  const entries = levels.flat().filter((entry) => !isHidden(entry.path));
  const files = entries.filter((entry) => entry.type === "file").map((entry) => entry.path);
  const folders = entries.filter((entry) => entry.type === "directory").map((entry) => entry.path);

  const deeper = await walkFiles(fs, folders, isHidden, counted + files.length);

  return [...files, ...deeper].slice(0, limit - counted);
}
