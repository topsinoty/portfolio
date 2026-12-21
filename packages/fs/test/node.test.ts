import assert from "node:assert/strict";
import { test } from "node:test";
import { nodeFs } from "@packages/fs/node";
import { decode, encode } from "@packages/core";

void test("CI mounts a folder read-only under the same root as the browser", async () => {
  const fs = await nodeFs("os");

  assert.equal(fs.status().backend, "node");
  const data = await fs.read("/etc/distro.toml");

  assert.ok(decode(data).includes("core ="));
  await assert.rejects(fs.read("/../package.json"), { message: "INVALID_PATH" });
  await assert.rejects(fs.write("/etc/file", encode("test")), { message: "READ_ONLY" });
});
