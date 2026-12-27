import assert from "node:assert/strict";
import { test } from "node:test";
import * as z from "zod/mini";
import { createPlatform } from "~/boot/platform/platform";
import { nodeHost } from "./support/host.ts";

const tick = z.object({ tag: z.literal("ok"), val: z.bigint() });

await test("P02: Now counts whole ticks and never decreases", async () => {
  const platform = createPlatform(await nodeHost());
  const ticks = Array.from({ length: 2000 }, () => tick.parse(platform.now()).val);

  assert.ok(ticks.every((value, index) => index === 0 || value >= (ticks[index - 1] ?? value)));
  assert.ok((ticks.at(-1) ?? 0n) < 2n ** 53n);
});
