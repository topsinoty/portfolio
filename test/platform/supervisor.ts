import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import * as z from "zod/mini";
import { startKernel } from "~/boot/platform/kernel";
import { nodeHost } from "./support/host.ts";

const catalog = z.array(z.object({ service: z.string(), version: z.string(), pin: z.string() }));
const trapped = z.object({ value: z.object({ alias: z.string(), operation: z.string() }) });

function origins(replies: ReadonlyArray<unknown>) {
  return replies.filter((reply) => {
    const found = trapped.safeParse(reply);

    return found.success && found.data.value.operation === "Origin";
  }).length;
}

await test("S09: each platform Run asks the plan's Supervisor to investigate, with the needs policy approves for its role", async () => {
  const entries = catalog.parse(
    JSON.parse(await readFile("os/share/contracts/catalog.json", "utf8")),
  );
  const roles = entries.filter((entry) =>
    ["os.journal#Journal", "os.supervisor#Supervisor"].includes(entry.service),
  );
  const seeds = await Promise.all(
    ["journal", "supervisor"].map(async (name) => readFile(`modules/${name}/build/artifact.wasm`)),
  );

  assert.equal(roles.length, 2);

  const host = await nodeHost();
  const image: unknown = await import(
    new URL("../../modules/bootloader/build/index.js", import.meta.url).href
  );
  const kernel = await startKernel(host, image);
  const plan = {
    profile: "browser-component",
    policy: "desktop",
    roles,
    choices: [],
    seeds: seeds.map((seed) => new Uint8Array(seed)),
  };
  const epoch = await kernel.start(plan);
  const before = origins(host.replies);

  await kernel.run(50n);

  assert.equal(host.workers.length, 2);
  assert.ok(origins(host.replies) > before);
  await kernel.shutdown(epoch);
});
