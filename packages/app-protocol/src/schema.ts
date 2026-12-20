import * as z from "zod/mini";

export const version = z.literal(1);

export const identifier = z.optional(z.string().check(z.minLength(1), z.maxLength(128)));

export const handle = z.int().check(z.nonnegative());

export const name = z.string().check(z.minLength(1), z.maxLength(128));

export const reason = z.string().check(z.maxLength(1024));

export const stream = z.enum(["stdout", "stderr"]);

export const exitCode = z.int().check(z.minimum(-255), z.maximum(255));

export const parameters = z.record(z.string(), z.unknown());

export const anything = z.optional(z.unknown());

export const words = z.array(z.string());

export const environment = z.record(z.string(), z.string());

export const positive = z.int().check(z.positive());

export const size = z.optional(
  z.strictObject({
    columns: positive,
    rows: positive,
  }),
);
