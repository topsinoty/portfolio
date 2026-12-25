import * as z from "zod/mini";
import { decode, encode } from "~/lib/runtime/core";
import type { FileSystem } from "~/lib/runtime/filesystem";

const values = z.record(z.string(), z.unknown());

export function createStateStore(
  fs: () => Pick<FileSystem, "stat" | "read" | "write">,
  path: string,
) {
  let loaded: Promise<Record<string, unknown>> | undefined;
  let saving: Promise<unknown> = Promise.resolve();
  let queued: Promise<void> | undefined;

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

      async function save() {
        try {
          await saving;
        } catch {
          await Promise.resolve();
        }

        queued = undefined;
        saving = fs().write(path, encode(JSON.stringify(state)));
        await saving;
      }

      queued ??= save();
      await queued;
    },
  };
}
