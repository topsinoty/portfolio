import * as z from "zod/mini";

const request = z.object({ key: z.string(), data: z.optional(z.string()) });

export interface Store {
  get(key: string): Promise<string | undefined> | string | undefined;
  put(key: string, data: string): unknown;
}

export function storage(store: Store) {
  return async (operation: string, payload: Uint8Array) => {
    const { key, data } = request.parse(JSON.parse(new TextDecoder().decode(payload)));

    if (operation === "Put" && data !== undefined) {
      await store.put(key, data);
    }
    const found = await store.get(key);
    const output = operation === "Get" && found !== undefined ? { data: found } : {};

    return new TextEncoder().encode(JSON.stringify({ ok: output }));
  };
}
