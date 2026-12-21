import assert from "node:assert/strict";
import { test } from "node:test";
import { folder } from "~/boot/node/snapshot";
import { decode } from "@packages/core";

void test("Node host loads a folder into the browser file snapshot shape", async () => {
  const files = await folder("os");
  const data = files.get("/etc/distro.toml");

  assert.ok(data);
  assert.ok(decode(data).includes("core ="));
});
