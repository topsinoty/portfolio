import { mkdir, writeFile } from "node:fs/promises";
import paths from "node:path";
import type { Files } from "~/lib/runtime/core";

export async function emit(files: Files) {
  const directory = process.env["OUTPUT"];

  if (!directory) {
    throw new Error("Missing staging directory");
  }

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
