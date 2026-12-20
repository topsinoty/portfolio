import type { Inputs } from "./types.ts";
import { memoryBase } from "../../../packages/fs/src/index.ts";
import type { Storage, Volume } from "../../usr/lib/runtime/storage.ts";

export function readOnly({ os, identity, options }: Pick<Inputs, "os" | "identity" | "options">) {
  const base = memoryBase(os);

  const volume: Volume["status"] = {
    backend: "node",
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
