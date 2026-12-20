import assert from "node:assert/strict";
import { test } from "node:test";
import { checkApp } from "../src/index.ts";

void test("runner accepts supported formats within the configured size", () => {
  assert.deepEqual(
    checkApp({
      format: "js",
      bytes: 10,
      maxBytes: 100,
    }),
    { ok: true },
  );

  assert.deepEqual(
    checkApp({
      format: "wasm",
      bytes: 100,
      maxBytes: 100,
    }),
    { ok: true },
  );
});

void test("runner denies unsupported formats and oversized apps", () => {
  assert.deepEqual(
    checkApp({
      format: "python",
      bytes: 10,
      maxBytes: 100,
    }),
    {
      ok: false,
      code: "UNSUPPORTED_FORMAT",
    },
  );

  assert.deepEqual(
    checkApp({
      format: "html",
      bytes: 101,
      maxBytes: 100,
    }),
    {
      ok: false,
      code: "APP_TOO_LARGE",
    },
  );
});
