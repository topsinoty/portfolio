import assert from "node:assert/strict";
import { test } from "node:test";
import { linkModule } from "../src/index.ts";

void test("linking rewrites only declared static ESM specifiers", () => {
  const source = 'import {read} from "topsi:fs@1";export const show=()=>read("topsi:fs@1");';
  const linked = linkModule(source, new Map([["topsi:fs@1", "blob:verified"]]));

  assert.equal(
    linked,
    'import {read} from "blob:verified";export const show=()=>read("topsi:fs@1");',
  );

  for (const code of [
    'import "./unlisted";',
    'import("https://example.test/x")',
    'export * from "./private"',
  ]) {
    assert.throws(() => linkModule(code, new Map()));
  }
});
