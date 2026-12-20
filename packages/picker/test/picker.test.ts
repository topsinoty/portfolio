import assert from "node:assert/strict";
import { test } from "node:test";
import { createPicker } from "../src/index.ts";

const settings = "System settings";

void test("picker filters entries without changing their order", () => {
  const picker = createPicker(["Terminal", "Editor", settings]);

  assert.deepEqual(picker.filter("te"), ["Terminal", settings]);
  assert.deepEqual(picker.filter(""), ["Terminal", "Editor", settings]);
});

void test("picker selects only an existing entry", () => {
  const picker = createPicker(["Terminal"]);

  assert.equal(picker.select("Terminal"), "Terminal");
  assert.equal(picker.select("Missing"), undefined);
});
