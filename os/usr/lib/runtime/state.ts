import * as z from "zod/mini";
import { decode, encode } from "../../../../packages/core/src/index.ts";
import type { FileSystem } from "../../../../packages/fs/src/index.ts";
import { schedule } from "../../../../packages/kernel/src/index.ts";

const values = z.record(z.string(), z.unknown());

export function createStateStore(
  fs: () => Pick<FileSystem, "stat" | "read" | "write">,
  path: string,
) {
  let loaded: Promise<Record<string, unknown>> | undefined;
  let isSaving = false;

  async function load() {
    const files = fs();

    if (!(await files.stat(path))) {
      return {};
    }

    const text = decode(await files.read(path));

    return values.parse(JSON.parse(text));
  }

  async function current() {
    loaded ??= load();

    return loaded;
  }

  async function save() {
    isSaving = false;
    const state = await current();

    await fs().write(path, encode(JSON.stringify(state)));
  }

  return {
    async read(key: string) {
      const state = await current();

      return state[key];
    },
    async write(key: string, value: unknown) {
      const state = await current();

      state[key] = value;

      if (isSaving) {
        return;
      }

      isSaving = true;
      schedule(() => void save(), 0);
    },
  };
}
