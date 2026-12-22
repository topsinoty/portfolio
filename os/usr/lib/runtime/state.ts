import * as z from "zod/mini";
import { decode, encode } from "~/usr/lib/runtime/core";
import type { FileSystem } from "~/usr/lib/runtime/filesystem";

const values = z.record(z.string(), z.unknown());

export function createStateStore(
  fs: () => Pick<FileSystem, "stat" | "read" | "write">,
  path: string,
) {
  let loaded: Promise<Record<string, unknown>> | undefined;
  let pending: Promise<void> = Promise.resolve();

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

  return {
    async read(key: string) {
      const state = await current();

      return state[key];
    },
    async write(key: string, value: unknown) {
      const state = await current();

      state[key] = value;
      const bytes = encode(JSON.stringify(state));
      const previous = pending;

      async function save() {
        try {
          await previous;
        } catch {
          await Promise.resolve();
        }

        await fs().write(path, bytes);
      }

      pending = save();
      await pending;
    },
  };
}
