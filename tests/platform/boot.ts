import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { startKernel } from "~/boot/platform/kernel";
import { nodeHost } from "./support/host.ts";
import * as other from "./support/kernel.ts";

const bootloader = "modules/boot/build/index.js";

async function digest(path: string) {
  return createHash("sha256")
    .update(await readFile(path))
    .digest("hex");
}

async function address(path: string) {
  const contents = await readFile(path);

  return `data:application/octet-stream;base64,${contents.toBase64()}`;
}

async function command(epoch: string, init: string) {
  return [
    "--epoch",
    epoch,
    "--profile",
    await address("os/share/profile.toml"),
    "--seed",
    await address("build/modules/journal/artifact.wasm"),
    "--init",
    init,
    "--",
  ];
}

async function machine(kernel?: unknown) {
  const host = await nodeHost();
  const image: unknown = await import(new URL(`../../${bootloader}`, import.meta.url).href);

  return { host, system: await startKernel({ ...host, kernel: kernel ?? host.kernel }, image) };
}

await test("B03: the bootloader hands the seeds it reads to the kernel, which starts the init", async () => {
  const { host, system } = await machine();

  assert.deepEqual(await system.boot(await command("epoch-b03", "journal")), { code: 0, text: "" });
  await system.run(50n);
  assert.equal(host.workers.length, 1);
  await system.halt("epoch-b03");
  await assert.rejects(system.halt("epoch-b03"));
});

await test("B01 B06: a second run and an init no seed names end with the kernel's outcome", async () => {
  const { system: missing } = await machine();
  const absent = await missing.boot(await command("epoch-b06", "absent"));

  assert.equal(absent.code, 1);
  assert.ok(absent.text.includes("MISSING"));

  const { system } = await machine();

  const first = await system.boot(await command("epoch-b01", "journal"));

  assert.equal(first.code, 0);

  const again = await system.boot(await command("epoch-b01-again", "journal"));

  assert.equal(again.code, 1);
  assert.ok(again.text.includes("CONFLICT"));
  await system.halt("epoch-b01");
});

await test("B12: a command line without an init gives the usage", async () => {
  const { system } = await machine();
  const written = await command("epoch-b12", "journal");
  const misused = await system.boot(written.slice(0, -3));

  assert.equal(misused.code, 2);
  assert.ok(misused.text.startsWith("usage: "));
});

await test("B09: one plan starts on two different kernels with the same bootloader", async () => {
  const digests = [];

  for (const kernel of [undefined, other]) {
    const { host, system } = await machine(kernel);

    const booted = await system.boot(await command("epoch-b09", "journal"));

    assert.equal(booted.code, 0);
    await system.run(50n);
    assert.ok(host.replies.some((reply) => JSON.stringify(reply).includes('"Origin"')));
    digests.push(await digest(bootloader));
    await system.halt("epoch-b09");
  }

  assert.equal(new Set(digests).size, 1);
});
