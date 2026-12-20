import assert from "node:assert/strict";
import { test } from "node:test";
import { createManifest } from "../../release/src/index.ts";
import { createSiteWorker } from "../src/index.ts";

const bytes = (value: string) => new TextEncoder().encode(value);

const homePage = "/index.html";

void test("site worker publishes verified immutable releases and serves the pointer", async () => {
  const firstFiles = new Map([[homePage, bytes("one")]]);

  const firstManifest = await createManifest(firstFiles, {
    releaseId: "one",
    commit: "a",
    sourceDateEpoch: 0,
  });

  const worker = createSiteWorker();

  await worker.publish(firstManifest, firstFiles);

  const response = await worker.fetch(new Request("https://site.test/"));

  assert.equal(await response.text(), "one");
  assert.equal(worker.currentRelease(), "one");
});

void test("site worker keeps the old release live when a new release is invalid", async () => {
  const firstFiles = new Map([[homePage, bytes("one")]]);

  const firstManifest = await createManifest(firstFiles, {
    releaseId: "one",
    commit: "a",
    sourceDateEpoch: 0,
  });

  const worker = createSiteWorker();

  await worker.publish(firstManifest, firstFiles);

  const invalidFiles = new Map([[homePage, bytes("tampered")]]);

  const secondManifest = await createManifest(new Map([[homePage, bytes("two")]]), {
    releaseId: "two",
    commit: "b",
    sourceDateEpoch: 0,
  });

  await assert.rejects(worker.publish(secondManifest, invalidFiles), {
    message: "RELEASE_VERIFY_FAILED",
  });

  const response = await worker.fetch(new Request("https://site.test/"));

  assert.equal(await response.text(), "one");
});
