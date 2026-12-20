import {
  version,
  instance,
  text,
  format,
  bytes,
  sha256,
  words,
  environment,
  maxBytes,
} from "./schema.ts";
import * as z from "zod/mini";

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

export const readyLimit = 10_000;
export const stopLimit = 2000;
