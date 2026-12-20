import * as z from "zod/mini";

const key = z.string();
const revision = z.int().check(z.minimum(0));
const bytes = z.instanceof(Uint8Array);
const profiles = z.union([z.literal("all"), z.array(key)]);

export const optionsSchema = z.strictObject({
  profiles,
  sourceDateEpoch: revision,
  releaseId: key,
  origin: key,
  base: key,
  features: z.record(key, z.boolean()),
});
export const filesSchema = z.map(key, bytes);
export const fileSchema = z.object({
  path: key,
  sha256: key.check(z.length(64)),
  size: revision,
});
export const manifestSchema = z.object({
  releaseId: key.check(z.length(64)),
  commit: key.check(z.length(40)),
  sourceDateEpoch: revision,
  files: z.array(fileSchema),
});
export const targetSchema = z.strictObject({
  generation: revision,
  base: key,
  features: z.record(key, z.boolean()),
});
export const deliverySchema = z.strictObject({
  generation: revision,
  files: filesSchema,
  revision,
});

export type Target = z.infer<typeof targetSchema>;
