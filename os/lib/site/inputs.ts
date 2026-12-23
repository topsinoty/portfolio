import type { Files } from "~/lib/runtime/core";
import type { site } from "@packages/site-build";

const roots = ["/srv/site/", "/var/lib/site/"];

export function siteInputs(files: Files): Map<string, Uint8Array> {
  return new Map([...files].filter(([path]) => roots.some((root) => path.startsWith(root))));
}

export function describeDiagnostic(item: site.Diagnostic): string {
  const { path, line, column, severity, code, message } = item;

  return `${path}:${String(line)}:${String(column)} ${severity} E_${code.toUpperCase()} ${message}`;
}
