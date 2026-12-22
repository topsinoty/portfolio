import * as z from "zod/mini";

export const descriptions = z.record(z.string(), z.string());

export const bindings = z.array(
  z.object({
    name: z.string(),
    path: z.string(),
    description: z.string(),
    usage: z.string(),
    package: z.string(),
    flags: z._default(descriptions, {}),
    subcommands: z._default(descriptions, {}),
  }),
);

export const response = z.strictObject({
  code: z.int(),
  output: z.optional(z.string()),
  error: z.optional(z.string()),
});
