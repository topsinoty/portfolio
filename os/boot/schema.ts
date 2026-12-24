import * as z from "zod/mini";
import type { Start } from "~/lib/runtime/executable";
import { plan } from "~/lib/runtime/plan";

export const outputFiles = z.map(z.string(), z.instanceof(Uint8Array));

export const natural = z.int().check(z.minimum(0));

export const kinds = z.enum(["tracked", "generated"]);

export const blob = z.optional(z.string());

export const manifestSchema = z.object({
  releaseId: z.string(),
  commit: z.string().check(z.length(40)),
  sourceDateEpoch: z.int(),
});

export const indexSchema = z.array(
  z.object({
    path: z.string(),
    size: natural,
    kind: kinds,
    blob,
  }),
);

export const name = z.string();

export const entryPoint = z.custom<Start>((value) => typeof value === "function");

export const entrySchema = z.object({ start: entryPoint });

export const strings = z.array(z.string());

export const moduleFile = z.object({
  label: z.string(),
  size: natural,
  imports: strings,
});

export const executable = z.object({
  entry: z.string(),
  target: z.exactOptional(z.string()),
});

export const archive = z.object({
  modules: z.array(moduleFile),
  paths: z.record(z.string(), executable),
  services: z.record(z.string(), z.string()),
});

export const runtimeSchema = z.object({
  plan,
  archive,
});
