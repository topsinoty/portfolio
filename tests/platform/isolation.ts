import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import * as z from "zod/mini";
import { createPlatform } from "~/boot/platform/platform";
import { nodeHost } from "./support/host.ts";

const prepared = z.object({ tag: z.literal("ok"), val: z.string() });
const event = z.object({ tag: z.literal("ok"), val: z.object({ cause: z.string() }) });
const trap = z.object({ operation: z.optional(z.string()), payload: z.instanceof(Uint8Array) });
const received = z.object({ tag: z.literal("ok"), val: trap });

await test("I06: a value crosses into a domain only as a copy, and no other domain can observe it", async () => {
  const host = await nodeHost();
  const platform = createPlatform(host);
  const image = new Uint8Array(await readFile("os/srv/modules/os/modules/journal.wasm"));
  const owner = prepared.parse(await platform.prepare([], image, "browser-component")).val;
  const other = prepared.parse(await platform.prepare([], image, "browser-component")).val;
  const secret = new TextEncoder().encode(JSON.stringify({ category: "c", detail: "secret" }));

  for (const domain of [owner, other]) {
    event.parse(await platform.dispatch(50n, domain, "initial"));
  }
  await platform.transfer(owner, "os.journal#Record", secret, "handler");
  assert.ok(secret.byteLength > 0);
  secret.fill(0);

  const ran = event.parse(await platform.dispatch(50n, owner, "handler")).val;
  const trapped = received.parse(await platform.receive(owner, "handler")).val;
  const outside = received.parse(await platform.receive(other, "handler")).val;

  assert.equal(ran.cause, "trap");
  assert.equal(trapped.operation, "Origin");
  assert.equal(outside.operation, undefined);
  assert.equal(outside.payload.length, 0);
  await Promise.all([owner, other].map(async (domain) => platform.discard(domain)));
});
