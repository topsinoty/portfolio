import * as z from "zod/mini";
import type { Files } from "@packages/core";
import { initSync, render } from "../build/native.js";
import image from "../build/image.json" with { type: "json" };
import type { BuildOptions, BuildResult } from "./types.ts";

const text = z.string();
const number = z.number();

const code = z.enum([
  "E_PARSE",
  "E_SCHEMA",
  "E_REF",
  "E_FACT",
  "E_TEMPLATE",
  "E_MISSING",
  "E_PROFILE",
  "E_PATH",
  "E_LIMIT",
  "E_TODO",
]);

const diagnostic = z.object({
  code,
  severity: z.enum(["error", "warning"]),
  path: text,
  message: text,
  line: number,
  column: number,
});

const response = z.object({
  ok: z.boolean(),
  files: z.map(text, z.array(number)),
  diagnostics: z.array(diagnostic),
});

const runtime = { isReady: false };

export function build(snapshot: Files, options: BuildOptions): Promise<BuildResult> {
  if (!runtime.isReady) {
    initSync({ module: Uint8Array.fromBase64(image) });
    runtime.isReady = true;
  }

  const files = new Map([...snapshot].map(([path, bytes]) => [path, [...bytes]]));

  const value: unknown = render({
    files,
    options,
  });

  const result = response.parse(value);

  if (!result.ok) {
    return Promise.resolve({
      ok: false,
      diagnostics: result.diagnostics,
    });
  }

  return Promise.resolve({
    ok: true,
    diagnostics: result.diagnostics,
    files: new Map([...result.files].map(([path, bytes]) => [path, new Uint8Array(bytes)])),
  });
}
