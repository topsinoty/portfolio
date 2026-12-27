import * as z from "zod/mini";

const request = z.object({ key: z.string(), data: z.optional(z.string()) });

export function storage(stored: Map<string, string>) {
  return (operation: string, payload: Uint8Array) => {
    const { key, data } = request.parse(JSON.parse(new TextDecoder().decode(payload)));

    if (operation === "Put" && data !== undefined) {
      stored.set(key, data);
    }
    const found = stored.get(key);
    const output = operation === "Get" && found !== undefined ? { data: found } : {};

    return new TextEncoder().encode(JSON.stringify({ ok: output }));
  };
}
