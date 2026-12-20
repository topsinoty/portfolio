export type AppFormat = "html" | "js" | "wasm";

export type AppCheck =
  Readonly<{ ok: true }> | Readonly<{ ok: false; code: "UNSUPPORTED_FORMAT" | "APP_TOO_LARGE" }>;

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
