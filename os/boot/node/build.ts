import type { Files } from "~/lib/runtime/core";
import type { BuildOptions } from "@packages/site-build";
import { build } from "~/lib/site/build/run";
import { describeDiagnostic, siteInputs } from "~/lib/site/inputs";
import { logger } from "~/boot/node/core";

export function buildPages(os: Files, options: BuildOptions) {
  const { ok, files, diagnostics } = build(siteInputs(os), options);
  const report = diagnostics.map((item) => describeDiagnostic(item)).join("\n");

  if (!ok) {
    throw new Error(`Site build failed:\n${report}`);
  }

  if (report) {
    logger.warn(report);
  }

  return files;
}
