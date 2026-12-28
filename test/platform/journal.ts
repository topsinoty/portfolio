import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import * as z from "zod/mini";
import { startKernel } from "~/boot/platform/kernel";
import { createPlatform } from "~/boot/platform/platform";
import { nodeHost } from "./support/host.ts";

const catalog = z.array(z.object({ service: z.string(), version: z.string(), pin: z.string() }));
const trapped = z.object({ value: z.object({ alias: z.string(), operation: z.string() }) });

const builds = [
  { language: "rust", path: "modules/journal/build/artifact.wasm" },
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
    } finally {
      await Promise.all(host.workers.map(async (worker) => worker.terminate()));
    }
  });
}

const prepared = z.object({ tag: z.literal("ok"), val: z.string() });
const event = z.object({ tag: z.literal("ok"), val: z.object({ cause: z.string() }) });
const answer = z.object({
  tag: z.literal("ok"),
  val: z.object({ payload: z.instanceof(Uint8Array) }),
});

await test("S10 V02: a Record whose Origin is refused ends with that refusal and the journal keeps serving", async () => {
  const platform = createPlatform(await nodeHost());
  const image = new Uint8Array(await readFile("modules/journal/build/artifact.wasm"));
  const domain = prepared.parse(await platform.prepare(image, "browser-component")).val;
  const record = new TextEncoder().encode(JSON.stringify({ category: "c", detail: "d" }));
  const refusal = new TextEncoder().encode(
    JSON.stringify({ err: { rejected: { reason: "DENIED" } } }),
  );

  event.parse(await platform.dispatch(50n, domain, "initial"));
  await platform.transfer(domain, "os.journal#Record", record, "first");
  assert.equal(event.parse(await platform.dispatch(50n, domain, "first")).val.cause, "trap");
  await platform.transfer(domain, undefined, refusal, "first");
  assert.equal(event.parse(await platform.dispatch(50n, domain, "first")).val.cause, "exit");

  const result = new TextDecoder().decode(
    answer.parse(await platform.receive(domain, "first")).val.payload,
  );

  assert.deepEqual(JSON.parse(result), { err: { rejected: { reason: "DENIED" } } });
  await platform.transfer(domain, "os.journal#Record", record, "second");
  assert.equal(event.parse(await platform.dispatch(50n, domain, "second")).val.cause, "trap");
  await platform.discard(domain);
});
