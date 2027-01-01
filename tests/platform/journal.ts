import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import * as z from "zod/mini";
import { startKernel } from "~/boot/platform/kernel";
import { nodeHost } from "./support/host.ts";
import { settle } from "./support/programs.ts";

const trapped = z.object({ value: z.object({ alias: z.string(), operation: z.string() }) });
const bootloader: unknown = await import(
  new URL("../../modules/boot/modules/index.js", import.meta.url).href
);
const settings = await readFile("os/boot/site/profile.toml");
const profile = `data:text/plain;base64,${settings.toBase64()}`;
const builds = [
  { origin: "released", path: "build/modules/journal/artifact.wasm" },
  { origin: "example", path: "docs/examples/journal/ts/modules/artifact.wasm" },
];

for (const { origin, path } of builds) {
  await test(`F03 S10 C02: a delivered record is stamped through a typed Origin import that suspends and resumes (${origin})`, async () => {
    const artifact = await readFile(path);
    const seed = `data:application/wasm;base64,${artifact.toBase64()}`;
    const host = await nodeHost();

    try {
      const kernel = await startKernel(host, bootloader);
      const epoch = `epoch-journal-${origin}`;

      assert.deepEqual(
        await kernel.boot([
          "--epoch",
          epoch,
          "--profile",
          profile,
          "--seed",
          seed,
          "--init",
          "journal",
          "--",
        ]),
        { code: 0, text: "" },
      );
      await kernel.deliver("os.journal#Journal", "Record", { category: "boot", detail: epoch });
      await settle({ kernel });

      assert.equal(host.workers.length, 1);
      assert.ok(
        host.replies.some((reply) => {
          const found = trapped.safeParse(reply);

          return (
            found.success &&
            found.data.value.operation === "Origin" &&
            found.data.value.alias === "os.process#Process"
          );
        }),
      );
      await kernel.halt(epoch);
    } finally {
      await Promise.all(host.workers.map(async (worker) => worker.terminate()));
    }
  });
}
