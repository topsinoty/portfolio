import type { readSite } from "./content.ts";

export type BuildOptions = Readonly<{
  profiles: "all" | ReadonlyArray<string>;
  sourceDateEpoch: number;
  releaseId: string;
  origin: string;
  base: string;
  features: Readonly<Record<string, boolean>>;
}>;

export type Code =
  | "E_PARSE"
  | "E_SCHEMA"
  | "E_REF"
  | "E_FACT"
  | "E_TEMPLATE"
  | "E_MISSING"
  | "E_PROFILE"
  | "E_PATH"
  | "E_LIMIT"
  | "E_TODO";

export type Diagnostic = Readonly<{
  code: Code;
  severity: "error" | "warning";
  path: string;
  message: string;
  line: number;
  column: number;
}>;

export type BuildResult =
  | { ok: true; files: Map<string, Uint8Array>; diagnostics: Array<Diagnostic> }
  | { ok: false; diagnostics: Array<Diagnostic> };

export type SiteModel = ReturnType<typeof readSite>;

export interface Page {
  route: string;
  template: string;
  title: string;
  description: string;
  sources: Array<string>;
  scope: object;
  indexed: boolean;
  canonical: string;
}
