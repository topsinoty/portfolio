import assert from "node:assert/strict";
import { test } from "node:test";
import { createFs } from "../../fs/src/index.ts";
import { createEditor } from "../src/index.ts";

void test("editor saves text through fs and reports the revision", async () => {
  const fs = createFs();
  const editor = createEditor(fs);

  editor.open("/home/visitor/notes.txt");
  editor.setText("hello");
  assert.equal(editor.status(), "pending");
  const saved = await editor.save();

  assert.equal(saved.status, "saved");
  assert.equal(saved.revision, 1);
  const snapshot = await fs.snapshot();

  assert.equal(new TextDecoder().decode(snapshot.read("/home/visitor/notes.txt")), "hello");
});

void test("editor refuses kernel-owned files", () => {
  const editor = createEditor(createFs());

  assert.throws(
    () => {
      editor.open("/proc/1/status");
    },
    { message: "READ_ONLY" },
  );
});
