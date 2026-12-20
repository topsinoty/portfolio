import { LiquidError } from "liquidjs";
import { messageOf } from "../../foundation/src/index.ts";

export interface BuildOptions {
  readonly profiles: "all" | ReadonlyArray<string>;
  readonly sourceDateEpoch: number;
  readonly releaseId: string;
  readonly origin: string;
  readonly base: string;
  readonly features: Readonly<Record<string, boolean>>;
}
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
export interface Diagnostic {
  readonly code: Code;
  readonly severity: "error" | "warning";
  readonly path: string;
  readonly message: string;
  readonly line: number;
  readonly column: number;
}
export type BuildResult =
  | { ok: true; files: Map<string, Uint8Array>; diagnostics: Array<Diagnostic> }
  | { ok: false; diagnostics: Array<Diagnostic> };

export class BuildFailure extends Error {
  readonly diagnostic: Diagnostic;
  constructor(code: Code, path: string, message: string, line = 1, column = 1) {
    super(message);

    this.diagnostic = {
      code,
      path,
      message,
      line,
      column,
      severity: "error",
    };
  }
}

export function attempt<T>(code: Code, path: string, operation: () => T): T {
  try {
    return operation();
  } catch (error) {
    if (error instanceof BuildFailure) {
      throw error;
    }

    const message = messageOf(error);
    const token = LiquidError.is(error) ? error.token : undefined;
    const [line, column] = token?.getPosition() ?? [];
    const result = message.includes("limit exceeded") ? "E_LIMIT" : code;

    throw new BuildFailure(result, token?.file ?? path, message.slice(0, 2000), line, column);
  }
}
