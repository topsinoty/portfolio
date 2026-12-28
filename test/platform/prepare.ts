import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { setTimeout } from "node:timers/promises";
import * as z from "zod/mini";
import { createPlatform } from "~/boot/platform/platform";
import { nodeHost } from "./support/host.ts";

const prepared = z.object({ tag: z.literal("ok"), val: z.string() });
const event = z.object({ tag: z.literal("ok"), val: z.object({ cause: z.string() }) });
const received = z.object({
  tag: z.literal("ok"),
  val: z.object({ payload: z.instanceof(Uint8Array) }),
});

await test("P03: Prepare makes a stopped domain and no image code runs until its initial thread is dispatched", async () => {
  const host = await nodeHost();
  const platform = createPlatform(host);
  const image = new Uint8Array(await readFile("modules/journal/build/artifact.wasm"));
  const domain = prepared.parse(await platform.prepare(image, "browser-component")).val;

  await setTimeout(100);
  const quiet = host.replies.length;
  const initial = received.parse(await platform.receive(domain, "initial")).val;

  assert.equal(quiet, 1);
  assert.equal(initial.payload.length, 0);

  const ran = event.parse(await platform.dispatch(50n, domain, "initial")).val;

  assert.ok(["exit", "trap"].includes(ran.cause), ran.cause);
  await platform.discard(domain);
});

const refused = z.object({ tag: z.literal("err") });

await test("P06: Discard stops the domain's Worker, refuses every later use and never reuses it", async () => {
  const host = await nodeHost();
  const platform = createPlatform(host);
  const image = new Uint8Array(await readFile("modules/journal/build/artifact.wasm"));
  const first = prepared.parse(await platform.prepare(image, "browser-component")).val;

  event.parse(await platform.dispatch(50n, first, "initial"));
  const worker = host.workers[0];
  const exited = worker ? once(worker, "exit") : Promise.reject(new Error("no worker"));

  await platform.discard(first);
  await exited;
  refused.parse(await platform.dispatch(50n, first, "initial"));
  refused.parse(await platform.receive(first, "initial"));
  refused.parse(await platform.transfer(first, "os.journal#Append", new Uint8Array(), "initial"));

  const second = prepared.parse(await platform.prepare(image, "browser-component")).val;
  const fresh = received.parse(await platform.receive(second, "initial")).val;

  assert.notEqual(second, first);
  assert.equal(host.workers.length, 2);
  assert.notEqual(host.workers[1], worker);
  assert.equal(fresh.payload.length, 0);
  await platform.discard(second);
});
