import assert from "node:assert/strict";
import { test } from "node:test";
import { create } from "@packages/desktop";

const desktop = create({ home: "/home/visitor" });

function storageText(backend: string, isReadOnly: boolean) {
  const [effect] = desktop.step({
    storage: {
      backend,
      readOnly: isReadOnly,
    },
  });

  return effect && "storageText" in effect ? effect.storageText.text : "";
}

void test("the bar only states measured storage facts", () => {
  assert.equal(storageText("memory", false), "Memory only");

  assert.equal(storageText("opfs", true), "Storage opfs, read only");
});
