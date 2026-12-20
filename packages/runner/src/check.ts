export type AppFormat = "html" | "js" | "wasm";

export type AppCheck =
  | { readonly ok: true }
  | { readonly ok: false; readonly code: "UNSUPPORTED_FORMAT" | "APP_TOO_LARGE" };

export function checkApp(input: {
  readonly format: string;
  readonly bytes: number;
  readonly maxBytes: number;
}): AppCheck {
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
