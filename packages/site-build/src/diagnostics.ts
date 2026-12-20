import { LiquidError } from "liquidjs";
import { messageOf } from "../../core/src/index.ts";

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
