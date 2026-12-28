import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import * as z from "zod/mini";
import { startKernel } from "~/boot/platform/kernel";
import { nodeHost } from "./support/host.ts";

const catalog = z.array(z.object({ service: z.string(), version: z.string(), pin: z.string() }));

await test("I01 S12: packages starts as a role linked to the loader, files and storage that policy approves, and writes nothing", async () => {
  const entries = catalog.parse(
    JSON.parse(await readFile("os/share/contracts/catalog.json", "utf8")),
  );
  const roles = entries.filter((entry) => entry.service === "os.packages#Packages");
  const seeds = await Promise.all(
    ["pkgm", "fs"].map(async (name) => readFile(`modules/${name}/build/artifact.wasm`)),
  );

  assert.equal(roles.length, 1);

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
  assert.equal(host.stored.size, 0);
  await kernel.shutdown(epoch);
});
