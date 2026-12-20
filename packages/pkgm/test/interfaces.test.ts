import assert from "node:assert/strict";
import { test } from "node:test";
import { readdir, readFile } from "node:fs/promises";
import { parseDefinition } from "../src/index.ts";

void test("all published interface definitions bind the filename to a valid major version and access level", async () => {
  const root = "os/usr/share/interfaces/";
  const entries = await readdir(root);

  await Promise.all(
    entries.map(async (file) => {
      assert.ok(file.endsWith(".toml"));
      const text = await readFile(root + file, "utf8");
      const spec = parseDefinition(file.slice(0, -5), text);

      assert.throws(() => parseDefinition(`${spec.name}@2`, text));

      if (["camera", "microphone", "clipboard-read"].includes(spec.name)) {
        assert.equal(spec.access, "ask");
      }

      if (["session", "process", "fs"].includes(spec.name)) {
        assert.equal(spec.access, "system");
      }
    }),
  );
});
