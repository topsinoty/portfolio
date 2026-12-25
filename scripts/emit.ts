import { lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import paths from "node:path";
import type { Files } from "~/lib/runtime/core";

export async function emit(files: Files, directory: string) {
  await Promise.all(
    files.entries().map(async ([name, bytes]) => {
      const file = paths.join(directory, name);
      const inside = paths.relative(directory, file);

      if (!inside || inside.startsWith("..") || paths.isAbsolute(inside)) {
        throw new Error(`Invalid file path: ${name}`);
      }

      await mkdir(paths.dirname(file), { recursive: true });
      await writeFile(file, bytes);
    }),
  );
}

async function existing(path: string) {
  try {
    return await lstat(path);
  } catch {
    return undefined;
  }
}

export async function publish(target: string, files: Files) {
  const parent = paths.dirname(target);

  await mkdir(parent, { recursive: true });

  const found = await existing(target);

  if (found && !found.isDirectory()) {
    throw new Error(`Refusing to replace ${target}`);
  }

  const temporary = await mkdtemp(paths.join(parent, ".stage-"));
  const stage = paths.join(temporary, "stage");
  const previous = paths.join(temporary, "previous");

  try {
    await emit(files, stage);

    if (found) {
      await rename(target, previous);
    }

    try {
      await rename(stage, target);
    } catch (error) {
      if (found) {
        await rename(previous, target);
      }

      throw error;
    }
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

async function isCurrent(file: string, bytes: Uint8Array) {
  try {
    return Buffer.from(bytes).equals(await readFile(file));
  } catch {
    return false;
  }
}

export async function generate(
  destination: string,
  files: Files,
  { isWritten }: Readonly<{ isWritten: boolean }>,
) {
  if (isWritten) {
    return emit(files, destination);
  }

  const checks = files
    .entries()
    .map(async ([name, bytes]) =>
      (await isCurrent(paths.join(destination, name), bytes)) ? [] : [name],
    );
  const results = await Promise.all(checks);
  const stale = results.flat();

  if (stale.length > 0) {
    throw new Error(`Stale generated files in ${destination}: ${stale.join(", ")}`);
  }

  return undefined;
}
