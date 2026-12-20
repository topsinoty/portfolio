import assert from "node:assert/strict";
import { test } from "node:test";
import { decode, encode } from "../../foundation/src/index.ts";
import { createFs, createOverlay, memoryBase } from "../../fs/src/index.ts";
import { createEditor } from "../src/index.ts";

const notes = "/home/visitor/notes.txt";

void test("the editor opens, edits and saves through fs and reports memory-only saves", async () => {
  const fs = createFs({ [notes]: encode("old") });
  const editor = createEditor(fs);
  let changes = 0;

  editor.subscribe(() => {
    changes += 1;
  });

  await editor.open(notes, 3);
  assert.equal(editor.text(), "old");
  assert.equal(editor.line(), 3);
  editor.setText("new");
  assert.equal(editor.status(), "pending");
  const saved = await editor.save();

  assert.equal(saved.status, "memory");
  assert.equal(editor.status(), "memory");
  assert.equal(decode(await fs.read(notes)), "new");
  assert.equal(changes, 3);
});

void test("a missing file opens empty and saves as a new file", async () => {
  const fs = createOverlay(memoryBase(new Map()), { backend: "opfs" });
  const editor = createEditor(fs);

  await editor.open(notes);
  assert.equal(editor.text(), "");
  editor.setText("hello");
  const saved = await editor.save();

  assert.equal(saved.status, "saved");
  assert.equal(editor.status(), "saved");
});

void test("kernel files open read-only and folders are refused", async () => {
  const fs = createFs({ "/home/visitor/sub/file": encode("x") });
  const editor = createEditor(fs);

  await editor.open("/proc/1/status");
  assert.equal(editor.status(), "read-only");

  assert.throws(() => {
    editor.setText("x");
  }, new Error("READ_ONLY"));

  const refused = await editor.save();

  assert.equal(refused.status, "failed");
  await assert.rejects(editor.open("/home/visitor/sub"));
});

void test("failed saves keep the text and show the error", async () => {
  const fs = createOverlay(memoryBase(new Map()), {
    readOnly: true,
    reason: "Another tab is editing",
  });

  const editor = createEditor(fs);

  await editor.open(notes);
  assert.equal(editor.status(), "read-only");

  const writable = createFs();
  const other = createEditor(writable);

  await other.open(notes);
  other.setText("kept");
  await writable.mkdir(notes);
  const failed = await other.save();

  assert.equal(failed.status, "failed");
  assert.equal(other.text(), "kept");
  assert.ok(other.error());
});
