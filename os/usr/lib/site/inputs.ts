import type { Files } from "../../../../packages/foundation/src/index.ts";
import type { Diagnostic } from "../../../../packages/site-build/src/index.ts";

const roots = ["/srv/site/", "/usr/share/applications/", "/var/lib/site/"];

export interface CheckOutcome {
  readonly code: number;
  readonly output: string;
  readonly error?: string;
}

export function isSiteInput(path: string) {
  return roots.some((root) => path.startsWith(root));
}

export function siteInputs(files: Files): Map<string, Uint8Array> {
  return new Map([...files].filter(([path]) => isSiteInput(path)));
}

export function describeDiagnostic(item: Diagnostic): string {
  const { path, line, column, severity, code, message } = item;

  return `${path}:${String(line)}:${String(column)} ${severity} ${code} ${message}`;
}

export function checkOutcome(diagnostics: ReadonlyArray<Diagnostic>, target = "/"): CheckOutcome {
  const problems = diagnostics.filter((item) => item.path.startsWith(target));

  if (problems.length === 0) {
    return {
      code: 0,
      output: "No problems found",
    };
  }

  return {
    code: problems.some((item) => item.severity === "error") ? 1 : 0,
    output: problems.map((item) => describeDiagnostic(item)).join("\n"),
    error: "Fix the listed files, then type check",
  };
}
