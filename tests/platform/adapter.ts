import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import * as z from "zod/mini";
import { createPlatform } from "~/boot/platform/platform";
import { nodeHost } from "./support/host.ts";

const operations = z.array(z.object({ target: z.string() }));
const service = z.object({ operations });
const model = z.object({ shapes: z.record(z.string(), z.unknown()) });

await test("P07: the host adapter implements exactly the Platform contract's operations and nothing more", async () => {
  const text = await readFile("os/srv/modules/os/codec/bundles/platform@0.6.0.json", "utf8");
  const { shapes } = model.parse(JSON.parse(text));
  const declared = service
    .parse(shapes["os.platform#Platform"])
    .operations.map(({ target }) => target.split("#", 2)[1] ?? "")
    .map((name) => name.charAt(0).toLowerCase() + name.slice(1));
  const implemented = Object.keys(createPlatform(await nodeHost()));

  assert.deepEqual(new Set(implemented), new Set(declared));
  assert.equal(implemented.length, declared.length);
});
