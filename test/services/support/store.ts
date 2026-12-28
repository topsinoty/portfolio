import * as z from "zod/mini";
import { ok } from "./service.ts";

const key = z.object({ key: z.string() });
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
  };
}
