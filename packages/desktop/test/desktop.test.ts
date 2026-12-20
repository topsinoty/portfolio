import assert from "node:assert/strict";
import { test } from "node:test";
import { createDesktop } from "../src/index.ts";

void test("desktop boots the foundation packages as one system", async () => {
  const desktop = createDesktop();

  assert.equal(desktop.kernel.ps()[0]?.pid, 1);
  const result = await desktop.shell.run("pwd");

  assert.equal(result.output, "/home/visitor");
  assert.equal(desktop.wm.workspace(), 1);
  desktop.editor.open("/home/visitor/notes.txt");
  desktop.editor.setText("hello");
  const saved = await desktop.editor.save();

  assert.equal(saved.status, "saved");
  await desktop.kernel.shutdown();
});
