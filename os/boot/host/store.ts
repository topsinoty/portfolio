import { openDB } from "idb";
import * as z from "zod/mini";
import type { Store } from "~/boot/host/storage";

const kept = z.optional(z.string());
const keys = z.array(z.string());

export function browserStore(name: string): Store {
  const database = openDB(name, 1, {
    upgrade: (opened) => {
      opened.createObjectStore("storage");
    },
  });

  return {
    get: async (key) => {
      const opened = await database;

      return kept.parse(await opened.get("storage", key));
    },
    put: async (key, data) => {
      const opened = await database;

      return opened.put("storage", data, key);
    },
    list: async () => {
      const opened = await database;

      return keys.parse(await opened.getAllKeys("storage"));
    },
    delete: async (key) => {
      const opened = await database;

      return opened.delete("storage", key);
    },
  };
}
