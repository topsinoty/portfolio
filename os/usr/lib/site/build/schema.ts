import { z } from "zod";

export const files = z.map(z.string(), z.instanceof(Uint8Array));

export const profiles = z.union([z.literal("all"), z.array(z.string())]);

export const options = z.strictObject({
  profiles,
  sourceDateEpoch: z.int(),
  releaseId: z.string(),
  origin: z.string(),
  base: z.string(),
  features: z.record(z.string(), z.boolean()),
});

export const input = z.strictObject({
  files,
  options,
});
