import { readFile } from "node:fs/promises";
import { ReadInput as FileRead } from "@contracts/files";
import { StageInput, UnstageInput } from "@contracts/kernel";
import { OpenInput, ReadInput as NetworkRead } from "@contracts/network";
import type { Needs } from "@contracts/types";
import type { infer as Infer } from "zod/mini";
import { called, ok, refused } from "./service.ts";
import { store } from "./store.ts";

export async function artifact(name: string) {
  const image = await readFile(`build/modules/${name}/artifact.wasm`);

  return image.toBase64();
}

export function sources(served: Record<string, string>) {
  const { stored, ...storage } = store();
  const staged = new Map<string, Infer<typeof Needs>>();
  const contents = new Map(Object.entries(served));

  return {
    stored,
    staged,
    imports: {
      ...called("os.program#Program"),
      ...storage,
      Open: (value: unknown) => {
        const { address } = OpenInput.parse(value);

        return contents.has(address) ? ok({ download: address }) : refused("MISSING");
      },
      Read: (value: unknown) => {
        const network = NetworkRead.safeParse(value);
        const key = network.success ? network.data.download : FileRead.parse(value).path;
        const data = contents.get(key);

        if (data === undefined) {
          return refused("MISSING");
        }

        return ok(network.success ? { data, done: true } : { data });
      },
      Stage: (value: unknown) => {
        const { seed } = StageInput.parse(value);

        staged.set(seed.module, seed.needs);

        return ok();
      },
      Unstage: (value: unknown) => {
        staged.delete(UnstageInput.parse(value).module);

        return ok();
      },
    },
  };
}
