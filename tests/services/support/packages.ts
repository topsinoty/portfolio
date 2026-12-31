import { readFile } from "node:fs/promises";
import * as z from "zod/mini";
import { called, ok, refused } from "./service.ts";
import { store } from "./store.ts";

const address = z.object({ address: z.string() });
const download = z.object({ download: z.string() });
const path = z.object({ path: z.string() });
const seed = z.object({ seed: z.looseObject({ module: z.string(), needs: z.array(z.unknown()) }) });
const module = z.object({ module: z.string() });

export async function artifact(name: string) {
  return (await readFile(`build/modules/${name}/artifact.wasm`)).toBase64();
}

export function sources(served: Record<string, string>) {
  const { stored, ...storage } = store();
  const staged = new Map<string, Array<unknown>>();
  const downloads: Array<string> = [];

  return {
    stored,
    staged,
    imports: {
      ...called("os.program#Program"),
      ...storage,
      Open: (value: unknown) => {
        const asked = address.parse(value).address;

        downloads.push(asked);

        return asked in served ? ok({ download: asked }) : refused("MISSING");
      },
      Read: (value: unknown) => {
        const parsed = download.safeParse(value);
        const key = parsed.success ? parsed.data.download : path.parse(value).path;
        const data = served[key];

        if (data === undefined) {
          return refused("MISSING");
        }

        return parsed.success ? ok({ data, done: true }) : ok({ data });
      },
      Stage: (value: unknown) => {
        const { module: name, needs } = seed.parse(value).seed;

        staged.set(name, needs);

        return ok();
      },
      Unstage: (value: unknown) => {
        staged.delete(module.parse(value).module);

        return ok();
      },
    },
  };
}
