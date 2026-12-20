import * as z from "zod/mini";

export const processInfo = z.object({
  pid: z.number(),
  parentPid: z.number(),
  name: z.string(),
  state: z.string(),
  package: z.string(),
  declaredMemory: z.optional(z.string()),
  measuredBytes: z.optional(z.number()),
});

export const mountInfo = z.object({
  path: z.string(),
  source: z.string(),
  writable: z.boolean(),
  exportable: z.boolean(),
});

export const state = z.object({
  processes: z.array(processInfo),
  mounts: z.array(mountInfo),
});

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
