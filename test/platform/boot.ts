import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { parse } from "smol-toml";
import * as z from "zod/mini";
import { startKernel } from "~/boot/platform/kernel";
import { nodeHost } from "./support/host.ts";
import * as other from "./support/kernel.ts";

const catalog = z.array(z.object({ service: z.string(), version: z.string(), pin: z.string() }));
const plan = z.object({ seeds: z.array(z.string()) });
const bootloader = "modules/boot/build/index.js";

async function digest(path: string) {
  return createHash("sha256")
    .update(await readFile(path))
    .digest("hex");
}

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
    new URL("../../modules/boot/build/index.js", import.meta.url).href
  );
  const kernel = await startKernel(host, image);
  const epoch = await kernel.start(empty);

  assert.ok(epoch.startsWith("epoch-"));
  await kernel.run(50n);
  await kernel.shutdown(epoch);
  await assert.rejects(kernel.shutdown(epoch));
});

await test("B10: a running system derives the policy it runs on from its own seeds, and nothing starts", async () => {
  const written = new Uint8Array(await readFile("os/etc/plan.toml"));
  const { seeds: names } = plan.parse(parse(new TextDecoder().decode(written)));
  const seeds = await Promise.all(
    names.map(
      async (name) => new Uint8Array(await readFile(`build/modules/${name}/artifact.wasm`)),
    ),
  );
  const host = await nodeHost();
  const image: unknown = await import(new URL(`../../${bootloader}`, import.meta.url).href);
  const machine = await startKernel(host, image);
  const { roles, choices } = await machine.derive(written, seeds);
  const epoch = await machine.start({ ...empty, roles, choices, seeds });
  const running = host.workers.length;
  const { policy } = await machine.derive(written, seeds);

  assert.deepEqual(policy, JSON.parse(await readFile("os/etc/policy.json", "utf8")));
  assert.equal(host.workers.length, running);
  await machine.shutdown(epoch);
});

await test("B09: one plan reaches readiness on two different kernels with the same bootloader", async () => {
  const trusted = catalog.parse(
    JSON.parse(await readFile("os/share/contracts/catalog.json", "utf8")),
  );
  const roles = trusted.filter(({ service }) => service === "os.journal#Journal");
  const journal = new Uint8Array(await readFile("build/modules/journal/artifact.wasm"));
  const requested = { ...empty, roles, seeds: [journal] };
  const shipped = await nodeHost();
  const digests = [];

  for (const kernel of [shipped.kernel, other]) {
    const host = { ...(await nodeHost()), kernel };
    const image: unknown = await import(new URL(`../../${bootloader}`, import.meta.url).href);
    const machine = await startKernel(host, image);
    const epoch = await machine.start(requested);

    assert.equal(host.workers.length, 1);
    assert.ok(host.replies.some((reply) => JSON.stringify(reply).includes('"Origin"')));
    digests.push(await digest(bootloader));
    await machine.shutdown(epoch);
  }

  assert.equal(roles.length, 1);
  assert.equal(new Set(digests).size, 1);
});
