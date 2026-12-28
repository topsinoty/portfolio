import assert from "node:assert/strict";
import { test } from "node:test";
import { startKernel } from "~/boot/platform/kernel";
import { nodeHost } from "./support/host.ts";

const empty = {
  profile: "browser-component",
  policy: "desktop",
  roles: [],
  choices: [],
  seeds: [],
};

await test("F02 B07: the trusted image boots an empty plan and shuts down", async () => {
  const host = await nodeHost();
  const image: unknown = await import(
    new URL("../../modules/bootloader/build/index.js", import.meta.url).href
  );
  const kernel = await startKernel(host, image);
  const epoch = await kernel.start(empty);

  assert.ok(epoch.startsWith("epoch-"));
  await kernel.run(50n);
  await kernel.shutdown(epoch);
  await assert.rejects(kernel.shutdown(epoch));
});
