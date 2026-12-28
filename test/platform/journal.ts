import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import * as z from "zod/mini";
import { startKernel } from "~/boot/platform/kernel";
import { nodeHost } from "./support/host.ts";

const catalog = z.array(z.object({ service: z.string(), version: z.string(), pin: z.string() }));
const trapped = z.object({ value: z.object({ alias: z.string(), operation: z.string() }) });

const builds = [
  { language: "go", path: "modules/journal/build/artifact.wasm" },
  { language: "typescript", path: "docs/examples/journal/ts/build/artifact.wasm" },
];

for (const { language, path } of builds) {
  await test(`F03 S10 C02: boot records its epoch in the journal through a typed Origin import that suspends and resumes (${language})`, async () => {
    const entries = catalog.parse(
      JSON.parse(await readFile("os/share/contracts/catalog.json", "utf8")),
    );
    const journal = entries.find((entry) => entry.service === "os.journal#Journal");
    const artifact = await readFile(path);

    assert.ok(journal);

    const host = await nodeHost();
    try {
      const image: unknown = await import(
        new URL("../../modules/bootloader/build/index.js", import.meta.url).href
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
            found.data.value.alias === "os:process/process@0.4.2"
          );
        }),
      );
      await kernel.shutdown(epoch);
    } finally {
      await Promise.all(host.workers.map(async (worker) => worker.terminate()));
    }
  });
}
