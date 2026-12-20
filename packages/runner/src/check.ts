import type { AppCheck } from "./types.ts";

export function checkApp(
  input: Readonly<{
    format: string;
    bytes: number;
    maxBytes: number;
  }>,
): AppCheck {
  if (!["html", "js", "wasm"].includes(input.format)) {
    return {
      ok: false,
      code: "UNSUPPORTED_FORMAT",
    };
  }

  if (!Number.isSafeInteger(input.bytes) || input.bytes < 0 || input.bytes > input.maxBytes) {
    return {
      ok: false,
      code: "APP_TOO_LARGE",
    };
  }

  return { ok: true };
}
