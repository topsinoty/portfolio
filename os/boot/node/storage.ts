import type { Inputs } from "~/boot/node/types";
import { memoryBase } from "~/usr/lib/runtime/filesystem";
import type { Storage, Volume } from "~/usr/lib/runtime/storage";

export function readOnly({ os, identity, options }: Pick<Inputs, "os" | "identity" | "options">) {
  const base = memoryBase(os);

  const volume: Volume["status"] = {
    backend: "memory",
    revision: 0,
    readOnly: true,
  };

  const storage: Storage = {
    mount: () => ({
      options,
      manifest: {
        ...identity,
        files: [],
      },
      status: volume,
      index: base.index,
      changes: [],
    }),
    read: (path) => base.read(path),
    save() {
      throw new Error("READ_ONLY");
    },
    staged: () => Promise.reject(new Error("No staged release")),
  };

  return {
    volume,
    storage,
  };
}
