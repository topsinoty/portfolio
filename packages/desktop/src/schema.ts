import * as z from "zod/mini";

export const wmSchema = z.strictObject({
  gap: z.int().check(z.minimum(0), z.maximum(64)),
  min_width: z.int().check(z.minimum(320), z.maximum(4000)),
  keys: z.strictObject({
    modifier: z.enum(["Alt", "Control", "Meta"]),
  }),
});

export const pickerSchema = z.strictObject({
  position: z.enum(["top", "centre"]),
  lines: z.int().check(z.minimum(3), z.maximum(40)),
  sources: z.array(z.enum(["apps", "commands", "files"])),
});
