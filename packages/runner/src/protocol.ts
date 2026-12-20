import * as z from "zod/mini";

const version = z.literal(1);
const instance = z.string().check(z.minLength(1), z.maxLength(128));
const text = z.string();
const format = z.enum(["html", "js", "wasm"]);
const bytes = z.instanceof(Uint8Array);
const sha256 = z.string().check(z.length(64));
const words = z.array(z.string());
const environment = z.record(z.string(), z.string());
const maxBytes = z.int().check(z.positive());

function kind<K extends string>(type: K) {
  return {
    v: version,
    type: z.literal(type),
    instance,
  };
}

export const siteSchema = z.discriminatedUnion("type", [
  z.strictObject({
    ...kind("load"),
    args: words,
    env: environment,
    format,
    bytes,
    sha256,
    maxBytes,
  }),
  z.strictObject({
    ...kind("to-app"),
    message: text,
  }),
  z.strictObject({
    ...kind("stop"),
    reason: text,
  }),
]);

export const runnerSchema = z.discriminatedUnion("type", [
  z.strictObject(kind("loaded")),
  z.strictObject({
    ...kind("failed"),
    error: text,
  }),
  z.strictObject({
    ...kind("from-app"),
    message: text,
  }),
  z.strictObject(kind("stopped")),
]);

export type SiteMessage = z.infer<typeof siteSchema>;
export type RunnerMessage = z.infer<typeof runnerSchema>;
export type Load = Extract<SiteMessage, { type: "load" }>;

export const readyLimit = 10_000;
export const stopLimit = 2000;
