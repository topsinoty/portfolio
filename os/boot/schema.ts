import * as z from "zod/mini";
import type { Start } from "../usr/lib/runtime/executable.ts";
import { plan } from "../usr/lib/runtime/plan.ts";

export const diagnostic = z.object({
  code: z.enum([
    "E_PARSE",
    "E_SCHEMA",
    "E_REF",
    "E_FACT",
    "E_TEMPLATE",
    "E_MISSING",
    "E_PROFILE",
    "E_PATH",
    "E_LIMIT",
    "E_TODO",
  ]),
  severity: z.enum(["error", "warning"]),
  path: z.string(),
  message: z.string(),
  line: z.number(),
  column: z.number(),
});

export const outputFiles = z.map(z.string(), z.instanceof(Uint8Array));

export const resultSchema = z.union([
  z.object({
    ok: z.literal(true),
    files: outputFiles,
    diagnostics: z.array(diagnostic),
  }),
  z.object({
    ok: z.literal(false),
    diagnostics: z.array(diagnostic),
  }),
]);

export const buildFile = z.object({ profile: z.optional(z.string()) });

export const hash = z.string().check(z.length(64));

export const natural = z.int().check(z.minimum(0));

export const kinds = z.enum(["tracked", "generated", "installed"]);

export const blob = z.optional(z.string());

export const fingerprint = z.object({
  path: z.string(),
  size: natural,
  sha256: hash,
});

export const manifestSchema = z.object({
  releaseId: hash,
  commit: z.string().check(z.length(40)),
  sourceDateEpoch: z.int(),
  files: z.array(fingerprint),
});

export const indexSchema = z.array(
  z.object({
    path: z.string(),
    size: natural,
    sha256: hash,
    kind: kinds,
    blob,
  }),
);

export const originsSchema = z.object({
  site: z.url(),
  preview: z.url(),
  runner: z.url(),
  auth: z.url(),
});

export const name = z.string();

export const names = z.array(name);

export const liveExport = z.tuple([name, z.boolean()]);

export const reexport = z.tuple([name, name]);

export const record = z.object({
  imports: names,
  exports: names,
  reexports: names,
  __syncModuleProgram__: name,
  __liveExportMap__: z.record(name, liveExport),
  __fixedExportMap__: z.record(name, z.tuple([name])),
  __reexportMap__: z.record(name, z.array(reexport)),
  __needsImport__: z.literal(false),
  __needsImportMeta__: z.boolean(),
});

export const entryPoint = z.custom<Start>((value) => typeof value === "function");

export const entrySchema = z.object({ start: entryPoint });

export const strings = z.array(z.string());

export const moduleFile = z.object({
  label: z.string(),
  size: natural,
  sha256: hash,
  imports: strings,
});

export const executable = z.object({
  entry: z.string(),
  grants: z.exactOptional(strings),
  target: z.exactOptional(z.string()),
});

export const archive = z.object({
  modules: z.array(moduleFile),
  paths: z.record(z.string(), executable),
});

export const runtimeSchema = z.object({
  plan,
  archive,
  host: hash,
});
