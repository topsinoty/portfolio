import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import * as z from "zod/mini";
import { startKernel } from "~/boot/platform/kernel";
import { nodeHost } from "./support/host.ts";

const catalog = z.array(z.object({ service: z.string(), version: z.string(), pin: z.string() }));
const trapped = z.object({ value: z.object({ alias: z.string(), operation: z.string() }) });

await test("S10 C02: boot records its epoch in the journal through a typed Origin import that suspends and resumes", async () => {
  const entries = catalog.parse(
    JSON.parse(await readFile("os/share/contracts/catalog.json", "utf8")),
  );
  const journal = entries.find((entry) => entry.service === "os.journal#Journal");
  const artifact = await readFile("modules/journal/build/artifact.wasm");

  assert.ok(journal);

  const host = await nodeHost();
  const image: unknown = await import(
    new URL("../../modules/boot/build/index.js", import.meta.url).href
  );
  const kernel = await startKernel(host, image);
  const plan = {
    profile: "browser-component",
    policy: "desktop",
    roles: [journal],
    choices: [],
    seeds: [new Uint8Array(artifact)],
  };
  const epoch = await kernel.start(plan);

  assert.ok(epoch.startsWith("epoch-"));
  assert.equal(host.workers.length, 1);
  assert.ok(
    host.replies.some((reply) => {
      const found = trapped.safeParse(reply);

      return (
        found.success &&
        found.data.value.operation === "Origin" &&
        found.data.value.alias === "os:process/process@0.4.1"
      );
    }),
  );
  await kernel.shutdown(epoch);
});
