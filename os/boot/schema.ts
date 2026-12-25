import * as z from "zod/mini";
import { plan } from "~/lib/runtime/plan";
import { archive, natural } from "~/lib/runtime/schema";

export const outputFiles = z.map(z.string(), z.instanceof(Uint8Array));

export const kinds = z.enum(["tracked", "generated"]);

export const blob = z.optional(z.string());

export const manifestSchema = z.object({
  releaseId: z.string(),
  commit: z.string().check(z.length(40)),
  sourceDateEpoch: z.int(),
});

export const indexSchema = z.array(
  z.object({ path: z.string(), size: natural, kind: kinds, blob }),
);

export const name = z.string();

export const strings = z.array(z.string());

export const runtimeSchema = z.object({ plan, archive });
