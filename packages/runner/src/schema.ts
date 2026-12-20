import * as z from "zod/mini";

export const version = z.literal(1);

export const instance = z.string().check(z.minLength(1), z.maxLength(128));

export const text = z.string();

export const format = z.enum(["html", "js", "wasm"]);

export const bytes = z.instanceof(Uint8Array);

export const sha256 = z.string().check(z.length(64));

export const words = z.array(z.string());

export const environment = z.record(z.string(), z.string());

export const maxBytes = z.int().check(z.positive());
