import { readdir, readFile } from 'node:fs/promises';
import paths from 'node:path';
import { comparePaths, type Files, isFilePath } from '../../packages/foundation/src/index.ts';
export async function folder(directory: string): Promise<Map<string, Uint8Array>> {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  const names: string[] = [];
  for (const entry of entries) {
    if (entry.isDirectory()) {
      continue;
    }
    const path = paths.join(entry.parentPath, entry.name);
    const name = '/' + paths.relative(directory, path).split(paths.sep).join('/');
    if (!entry.isFile() || !isFilePath(name)) {
      throw new Error('Unsupported entry: ' + name);
    }
    names.push(name);
  }
  const files = new Map<string, Uint8Array>();
  for (const name of names.toSorted(comparePaths)) {
    const bytes = await readFile(paths.join(directory, name));
    files.set(name, new Uint8Array(bytes));
  }
  return files;
}
export function siteInputs(files: Files): Map<string, Uint8Array> {
  return new Map(
    [...files].filter(([path]) =>
      ['/srv/site/', '/usr/share/applications/', '/var/lib/site/'].some((prefix) =>
        path.startsWith(prefix),
      ),
    ),
  );
}
