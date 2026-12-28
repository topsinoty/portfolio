import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import * as z from "zod/mini";
import { startKernel } from "~/boot/platform/kernel";
import { nodeHost } from "./support/host.ts";

const catalog = z.array(z.object({ service: z.string(), version: z.string(), pin: z.string() }));

await test("P09 S12: display and files start with what policy approves for their roles", async () => {
  const entries = catalog.parse(
    JSON.parse(await readFile("os/share/contracts/catalog.json", "utf8")),
  );
  const roles = entries.filter((entry) =>
    ["os.display#Display", "os.files#Files"].includes(entry.service),
  );
  const seeds = await Promise.all(
    ["display-server", "fs"].map(async (name) => readFile(`modules/${name}/build/artifact.wasm`)),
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

  assert.equal(host.workers.length, 2);
  await kernel.shutdown(epoch);
});
