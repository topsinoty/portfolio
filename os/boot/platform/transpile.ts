import * as z from "zod/mini";

const glue = z.object({
  start: z.custom<(imports: unknown) => Promise<unknown>>((value) => typeof value === "function"),
});
const exported = z.object({
  transpile: z.custom<(image: Uint8Array) => Promise<string>>(
    (value) => typeof value === "function",
  ),
});

export async function transpiler(module: unknown) {
  return exported.parse(await glue.parse(module).start({})).transpile;
}
