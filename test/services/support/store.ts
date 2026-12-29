import * as z from "zod/mini";
import { ok } from "./service.ts";

const key = z.object({ key: z.string() });
const listed = z.object({ prefix: z.string() });
const entry = z.object({ key: z.string(), data: z.string() });

export function store() {
  const stored = new Map<string, string>();

  return {
    stored,
    Get: (value: unknown) => {
      const data = stored.get(key.parse(value).key);

      return ok(data === undefined ? {} : { data });
    },
    Put: (value: unknown) => {
      const put = entry.parse(value);

      stored.set(put.key, put.data);

      return ok();
    },
    List: (value: unknown) => {
      const { prefix } = listed.parse(value);
      const keys = stored.keys().filter((name) => name.startsWith(prefix));

      return ok({ keys: keys.toArray().toSorted((first, second) => first.localeCompare(second)) });
    },
    Delete: (value: unknown) => {
      stored.delete(key.parse(value).key);

      return ok();
    },
  };
}
