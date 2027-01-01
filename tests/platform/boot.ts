import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { type TestContext, test } from "node:test";
import * as z from "zod/mini";
import { RunOutput } from "@contracts/program";
import { startKernel } from "~/boot/platform/kernel";
import { nodeHost } from "./support/host.ts";
import { alternateKernel } from "./support/kernel.ts";
import { program } from "./support/programs.ts";

const bootloader: unknown = await import(
  new URL("../../modules/boot/modules/index.js", import.meta.url).href
);
const profileText = await readFile("os/boot/site/profile.toml", "utf8");
const profile = `data:text/plain;base64,${Buffer.from(profileText).toBase64()}`;
const journal = await address("build/modules/journal/artifact.wasm");
const closed = { payload: { tag: "rejected", val: { reason: "closed" } } };
const succeeded = { code: 0, text: "" };
const received = z.object({ value: z.object({ payload: z.instanceof(Uint8Array) }) });
const outcome = z.object({ ok: RunOutput });

async function address(path: string) {
  const contents = await readFile(path);

  return `data:application/wasm;base64,${contents.toBase64()}`;
}

function command(
  epoch: string,
  init: string,
  {
    settings = profile,
    seed = journal,
    handed = [],
  }: { settings?: string; seed?: string; handed?: ReadonlyArray<string> } = {},
) {
  return ["--epoch", epoch, "--profile", settings, "--seed", seed, "--init", init, "--", ...handed];
}

async function machine(context: TestContext) {
  const host = await nodeHost();

  context.after(async () => {
    await Promise.all(host.workers.map(async (worker) => worker.terminate()));
  });

  return { host, system: await startKernel(host, bootloader) };
}

await test("B03 K10: the bootloader hands over the seed and the kernel runs the named init", async (context) => {
  const { host, system } = await machine(context);
  const quiet = await program("quiet", "(i32.const 2048)");
  const seed = `data:application/wasm;base64,${quiet.artifact.toBase64()}`;

  assert.deepEqual(
    await system.boot(command("epoch-b03", "quiet", { seed, handed: ["now"] })),
    succeeded,
  );
  assert.deepEqual(await system.run(1000n), { more: false });
  assert.equal(host.workers.length, 1);
  const results = host.replies.flatMap((reply) => {
    const found = received.safeParse(reply);

    return found.success
      ? [outcome.parse(JSON.parse(new TextDecoder().decode(found.data.value.payload))).ok]
      : [];
  });

  assert.deepEqual(results, [succeeded]);
  await assert.rejects(system.run(50n), closed);
  await system.halt("epoch-b03");
  await assert.rejects(system.halt("epoch-b03"), closed);
});

await test("B01: racing bootloader runs start one epoch and the next boot uses its fresh ID", async (context) => {
  const { host, system } = await machine(context);
  const epochs = ["epoch-b01", "epoch-b01-again"];
  const results = await Promise.all(
    epochs.map(async (epoch) => system.boot(command(epoch, "journal"))),
  );

  assert.deepEqual(results, [succeeded, { code: 1, text: "Kernel.Initialize: CONFLICT" }]);
  assert.equal(host.workers.length, 1);
  await system.halt("epoch-b01");
  assert.deepEqual(await system.boot(command("epoch-b01-again", "journal")), succeeded);
  await assert.rejects(system.halt("epoch-b01"), closed);
  await system.halt("epoch-b01-again");
});

await test("B06 V02: a missing init leaves no epoch and a corrected run boots", async (context) => {
  const { host, system } = await machine(context);

  assert.deepEqual(await system.boot(command("epoch-b06", "absent")), {
    code: 1,
    text: "Kernel.Initialize: MISSING",
  });
  assert.equal(host.workers.length, 0);
  await assert.rejects(system.run(50n), closed);
  assert.deepEqual(await system.boot(command("epoch-b06-retry", "journal")), succeeded);
  assert.equal(host.workers.length, 1);
  await system.halt("epoch-b06-retry");
});

await test("F06: a profile without a positive interruption bound is refused before execution", async (context) => {
  const { host, system } = await machine(context);
  const settings = `data:text/plain;base64,${Buffer.from(profileText.replace("interrupt-ticks = 50", "interrupt-ticks = 0")).toBase64()}`;

  assert.deepEqual(await system.boot(command("epoch-f06", "journal", { settings })), {
    code: 1,
    text: `${settings}: UNSUPPORTED`,
  });
  assert.equal(host.workers.length, 0);
  await assert.rejects(system.run(50n), closed);
});

await test("B12: a seed without a manifest and a command without an init leave no epoch", async (context) => {
  const { host, system } = await machine(context);
  const seed = "data:application/wasm;base64,AGFzbQ0AAQA=";

  assert.deepEqual(await system.boot(command("epoch-b12", "journal", { seed })), {
    code: 1,
    text: `${seed}: INVALID`,
  });
  assert.deepEqual(await system.boot(command("epoch-b12", "journal").slice(0, -3)), {
    code: 2,
    text: "usage: boot --epoch <id> --profile <address> [--seed <address>]... --init <module> -- [argument]...",
  });
  assert.equal(host.workers.length, 0);
  await assert.rejects(system.run(50n), closed);
});

await test("B09: the same bootloader hands the same plan to two typed kernel components", async (context) => {
  const { host, system } = await machine(context);
  const written = command("epoch-b09", "journal", { handed: ["", "sentinel"] });

  assert.deepEqual(await system.boot(written), succeeded);
  assert.deepEqual(await system.run(1000n), { more: false });
  assert.equal(host.workers.length, 1);
  await system.halt("epoch-b09");
  const other = await startKernel({ ...host, kernel: await alternateKernel(host) }, bootloader);

  assert.deepEqual(await other.boot(written), succeeded);
  assert.deepEqual(await other.run(50n), { more: true });
});
