import type { Code, Diagnostic } from "./types.ts";
import { LiquidError } from "liquidjs";
import { messageOf } from "../../core/src/index.ts";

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
