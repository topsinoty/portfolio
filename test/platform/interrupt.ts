import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { setTimeout } from "node:timers/promises";
import { parse } from "@bytecodealliance/jco-transpile/wasm-tools";
import * as z from "zod/mini";
import { createPlatform } from "~/boot/platform/platform";
import { bounds, nodeHost } from "./support/host.ts";

const counted = 100_000_000;
const image = await parse(`(component
  (core module $m
    (func (export "spin") (loop $again (br $again)))
    (func (export "count") (result i32) (local $n i32)
      (loop $again
        (local.set $n (i32.add (local.get $n) (i32.const 1)))
        (br_if $again (i32.lt_u (local.get $n) (i32.const ${String(counted)}))))
      (local.get $n)))
  (core instance $i (instantiate $m))
  (type $unit (func))
  (type $number (func (result u32)))
  (func $spin (type $unit) (canon lift (core func $i "spin")))
  (func $count (type $number) (canon lift (core func $i "count")))
  (instance $journal (export "record" (func $spin)))
  (instance $files (export "checkpoint" (func $count)))
  (export "os:journal/journal@0.5.0" (instance $journal))
  (export "os:files/files@0.5.0" (instance $files)))`);

const prepared = z.object({ tag: z.literal("ok"), val: z.string() });
const event = z.object({ tag: z.literal("ok"), val: z.object({ cause: z.string() }) });
const received = z.object({
  tag: z.literal("ok"),
  val: z.object({ payload: z.instanceof(Uint8Array) }),
});

const platform = createPlatform(await nodeHost());
const opened = new Set<string>();

async function cause(budget: bigint, domain: string, thread: string) {
  return event.parse(await platform.dispatch(budget, domain, thread)).val.cause;
}

async function prepare(entry: string, input: unknown, thread: string) {
  const domain = prepared.parse(await platform.prepare(image, "browser-component")).val;

  opened.add(domain);
  assert.equal(await cause(bounds.interruptTicks, domain, "initial"), "exit");
  await platform.transfer(domain, entry, new TextEncoder().encode(JSON.stringify(input)), thread);

  return domain;
}

async function outcome(domain: string) {
  const { payload } = received.parse(await platform.receive(domain, "count")).val;

  return z.unknown().parse(JSON.parse(new TextDecoder().decode(payload)));
}

afterEach(async () => {
  await Promise.all([...opened].map(async (domain) => platform.discard(domain)));
  opened.clear();
});

await test("P05: Interrupt recovers an infinite loop within interruptTicks and keeps it, and a peer on the lane progresses", async () => {
  const spinner = await prepare("os.journal#Record", { category: "p05", detail: "spin" }, "spin");
  const peer = await prepare("os.files#Checkpoint", {}, "count");
  const running = platform.dispatch(bounds.transitionTicks, spinner, "spin");

  await setTimeout(10);
  const started = performance.now();

  await platform.interrupt(spinner);
  assert.equal(event.parse(await running).val.cause, "expired");
  assert.ok(performance.now() - started < Number(bounds.interruptTicks));

  const turns = { peer: 0 };
  let ended = "expired";

  while (ended === "expired" && turns.peer < 1000) {
    assert.equal(await cause(5n, spinner, "spin"), "expired");
    ended = await cause(5n, peer, "count");
    turns.peer += 1;
  }

  assert.equal(ended, "exit");
  assert.ok(turns.peer > 1);
  assert.deepEqual(await outcome(peer), { ok: { revision: counted } });
});

await test("P05: a counter suspended at the end of its budget resumes with its count", async () => {
  const counter = await prepare("os.files#Checkpoint", {}, "count");
  const causes: Array<string> = [];

  while (causes.at(-1) !== "exit" && causes.length < 1000) {
    causes.push(await cause(5n, counter, "count"));
    await setTimeout(1);
  }

  assert.ok(causes.length > 2);
  assert.deepEqual(new Set(causes), new Set(["expired", "exit"]));
  assert.deepEqual(await outcome(counter), { ok: { revision: counted } });
});
