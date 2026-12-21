import assert from "node:assert/strict";
import { test } from "node:test";
import { storageText } from "~/boot/desktop/bar";

void test("the bar only states measured storage facts", () => {
  assert.equal(
    storageText({
      backend: "memory",
      revision: 0,
      readOnly: false,
    }),
    "Memory only",
  );

  assert.equal(
    storageText({
      backend: "opfs",
      revision: 2,
      readOnly: true,
    }),
    "Storage opfs, read only",
  );
});
