import * as z from "zod/mini";

const named = z.object({ key: z.string() });
const entry = z.object({ key: z.string(), data: z.string() });
const listed = z.object({ prefix: z.string() });

export interface Store {
  get(key: string): Promise<string | undefined> | string | undefined;
  put(key: string, data: string): unknown;
  list(): Promise<ReadonlyArray<string>> | ReadonlyArray<string>;
  delete(key: string): unknown;
}

export function storage(store: Store) {
  async function serve(operation: string, input: unknown) {
    switch (operation) {
      case "Get": {
        const data = await store.get(named.parse(input).key);

        return data === undefined ? {} : { data };
      }
      case "Put": {
        const { key, data } = entry.parse(input);

        await store.put(key, data);

        return {};
      }
      case "List": {
        const { prefix } = listed.parse(input);
        const keys = await store.list();

        return {
          keys: keys
            .filter((key) => key.startsWith(prefix))
            .toSorted((first, second) => first.localeCompare(second)),
        };
      }
      case "Delete": {
        await store.delete(named.parse(input).key);

        return {};
      }
      default: {
        throw new Error(`Storage does not offer ${operation}`);
      }
    }
  }

  return async (operation: string, payload: Uint8Array) => {
    const output = await serve(operation, JSON.parse(new TextDecoder().decode(payload)));

    return new TextEncoder().encode(JSON.stringify({ ok: output }));
  };
}
