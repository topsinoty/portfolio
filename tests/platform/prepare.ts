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
const named = z.object({ operation: z.optional(z.string()) });
const trap = z.object({ tag: z.literal("ok"), val: named });

const initializer =
  'export async function start(imports) { await imports["os:process/process"].origin(); return {}; }';

await test("P03: Prepare makes a stopped domain and an initializer that calls an import runs only on the initial dispatch", async () => {
  const host = await nodeHost();
  const platform = createPlatform({ ...host, transpile: () => Promise.resolve(initializer) });
  const domain = prepared.parse(
    await platform.prepare([], new Uint8Array(), "browser-component"),
  ).val;

  await setTimeout(100);
  const quiet = host.replies.length;
  const initial = received.parse(await platform.receive(domain, "initial")).val;

  assert.equal(quiet, 1);
  assert.equal(initial.payload.length, 0);

  const ran = event.parse(await platform.dispatch(50n, domain, "initial")).val;
  const trapped = trap.parse(await platform.receive(domain, "initial")).val;

  assert.equal(ran.cause, "trap");
  assert.equal(trapped.operation, "Origin");
  await platform.discard(domain);
});

const refused = z.object({ tag: z.literal("err") });

await test("P06: Discard stops the domain's Worker, refuses every later use and never reuses it", async () => {
  const host = await nodeHost();
  const platform = createPlatform(host);
  const image = new Uint8Array(await readFile("os/srv/modules/os/modules/journal.wasm"));
  const first = prepared.parse(await platform.prepare([], image, "browser-component")).val;

  event.parse(await platform.dispatch(50n, first, "initial"));
  const worker = host.workers[0];
  const exited = worker ? once(worker, "exit") : Promise.reject(new Error("no worker"));

  await platform.discard(first);
  await exited;
  refused.parse(await platform.dispatch(50n, first, "initial"));
  refused.parse(await platform.receive(first, "initial"));
  refused.parse(await platform.transfer(first, "os.journal#Append", new Uint8Array(), "initial"));

  const second = prepared.parse(await platform.prepare([], image, "browser-component")).val;
  const fresh = received.parse(await platform.receive(second, "initial")).val;

  assert.notEqual(second, first);
  assert.equal(host.workers.length, 2);
  assert.notEqual(host.workers[1], worker);
  assert.equal(fresh.payload.length, 0);
  await platform.discard(second);
});

const failed = z.object({
  tag: z.literal("err"),
  val: z.object({ tag: z.string(), val: z.unknown() }),
});

await test("P08: a facility lost before a call is CLOSED, and one lost or silent after it is UNKNOWN within the transition bound", async () => {
  const host = await nodeHost();
  const lost = new Map<string, Promise<Uint8Array>>([
    ["hang", Promise.withResolvers<Uint8Array>().promise],
  ]);
  const platform = createPlatform({
    ...host,
    bounds: { ...host.bounds, transitionTicks: 200n },
    facilities: {
      "os.storage#Storage": async (operation) => {
        const pending = lost.get(operation);

        return pending ?? Promise.reject(new Error("disconnected"));
      },
    },
  });
  const before = failed.parse(
    await platform.access("os.presentation#Presentation", "Show", new Uint8Array()),
  );
  const dropped = failed.parse(
    await platform.access("os.storage#Storage", "Put", new Uint8Array()),
  );
  const started = performance.now();
  const silent = failed.parse(
    await platform.access("os.storage#Storage", "hang", new Uint8Array()),
  );

  assert.deepEqual(before.val, { tag: "rejected", val: { reason: "closed" } });
  assert.deepEqual(dropped.val, { tag: "interrupted", val: { outcome: "unknown" } });
  assert.deepEqual(silent.val, { tag: "interrupted", val: { outcome: "unknown" } });
  assert.ok(performance.now() - started < 1000);
});
