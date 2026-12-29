import assert from "node:assert/strict";
import { test } from "node:test";
import { parse } from "@bytecodealliance/jco-transpile/wasm-tools";
import * as z from "zod/mini";
import { createPlatform } from "~/boot/platform/platform";
import { bounds, nodeHost } from "./support/host.ts";

const image = await parse(`(component
  (core module $m
    (memory (export "memory") 1)
    (global $next (mut i32) (i32.const 1024))
    (global $runs (mut i32) (i32.const 0))
    (func (export "realloc") (param i32 i32 i32 i32) (result i32) (local $at i32)
      (local.set $at (i32.and (i32.add (global.get $next) (i32.const 7)) (i32.const -8)))
      (global.set $next (i32.add (local.get $at) (local.get 3)))
      (local.get $at))
    (func (export "run") (param $list i32) (param $count i32) (param i32 i32) (result i32) (local $index i32) (local $weighted i32)
      (global.set $runs (i32.add (global.get $runs) (i32.const 1)))
      (block $done
        (loop $each
          (br_if $done (i32.ge_u (local.get $index) (local.get $count)))
          (local.set $weighted
            (i32.add (local.get $weighted)
              (i32.mul (i32.add (local.get $index) (i32.const 1))
                (i32.load offset=4 (i32.add (local.get $list) (i32.mul (local.get $index) (i32.const 8)))))))
          (local.set $index (i32.add (local.get $index) (i32.const 1)))
          (br $each)))
      (i32.add (i32.mul (global.get $runs) (i32.const 10000))
        (i32.add (i32.mul (local.get $count) (i32.const 100)) (local.get $weighted)))))
  (core instance $i (instantiate $m))
  (type $run (func (param "arguments" (list string)) (param "program" string) (result s32)))
  (func $run (type $run)
    (canon lift (core func $i "run") (memory (core memory $i "memory")) (realloc (core func $i "realloc"))))
  (instance $program (export "run" (func $run)))
  (export "os:program/program@0.5.0" (instance $program)))`);

const prepared = z.object({ tag: z.literal("ok"), val: z.string() });
const event = z.object({ tag: z.literal("ok"), val: z.object({ cause: z.string() }) });
const received = z.object({
  tag: z.literal("ok"),
  val: z.object({ payload: z.instanceof(Uint8Array) }),
});
const code = z.object({ ok: z.object({ code: z.number() }) });
const platform = createPlatform(await nodeHost());
const encoder = new TextEncoder();

async function prepare() {
  const domain = prepared.parse(await platform.prepare(image, "browser-component")).val;

  assert.equal(
    event.parse(await platform.dispatch(bounds.interruptTicks, domain, "initial")).val.cause,
    "exit",
  );

  return domain;
}

async function run(domain: string, thread: string, values: Array<string>) {
  const input = encoder.encode(JSON.stringify({ arguments: values, program: "sum" }));

  await platform.transfer(domain, "os.program#Run", input, thread);
  assert.equal(
    event.parse(await platform.dispatch(bounds.interruptTicks, domain, thread)).val.cause,
    "exit",
  );
  const { payload } = received.parse(await platform.receive(domain, thread)).val;

  return code.parse(JSON.parse(new TextDecoder().decode(payload))).ok.code;
}

await test("S05: Run receives every argument in order, empty ones included, and only a fresh process starts with fresh state", async () => {
  const values = ["", "x", "", "yy"];
  const [first, second] = [await prepare(), await prepare()];

  try {
    assert.deepEqual(
      await Promise.all([run(first, "one", values), run(second, "two", values)]),
      [10_410, 10_410],
    );
    assert.equal(await run(first, "again", ["yy", "x", "", ""]), 20_404);
  } finally {
    await Promise.all([platform.discard(first), platform.discard(second)]);
  }
});
