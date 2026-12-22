import assert from "node:assert/strict";
import { test } from "node:test";
import { encode } from "@packages/core";
import {
  createPreviewStore,
  memoryCache,
  parseAddress,
  previewBase,
  keepInside,
  createPreviewWorker,
  type Delivery,
} from "@packages/preview";

const session = "6f1c2f0e-8c1b-4d0b-9a4e-2f1d3c4b5a69";
const other = "0b5a3c1d-2e4f-4a6b-8c9d-1e2f3a4b5c6d";
const home = "/index.html";
const idleLimit = 30 * 60 * 1000;

function delivery(id: string, generation: number, files: Delivery["files"]): Delivery {
  return {
    type: "deliver",
    session: id,
    files,
    generation,
  };
}

void test("addresses must name a session, a generation and a safe file", () => {
  assert.deepEqual(parseAddress(previewBase(session, 2)), {
    session,
    generation: 2,
    path: home,
  });

  assert.equal(parseAddress(`/s/${session}/0/index.html`), undefined);
  assert.equal(parseAddress("/s/not-a-session/1/index.html"), undefined);
  assert.equal(parseAddress(`/s/${session}/1/../secret`), undefined);
  assert.equal(parseAddress(`/x/${session}/1/index.html`), undefined);
});

void test("only the newest generation of a session is served", async () => {
  const clock = { now: 0 };
  const store = createPreviewStore(memoryCache(), () => clock.now);

  const first = await store.deliver(delivery(session, 1, [[home, encode("one")]]));

  assert.deepEqual(first, {
    type: "stored",
    generation: 1,
  });

  assert.deepEqual(await store.read(`/s/${session}/1/`), encode("one"));

  await store.deliver(delivery(session, 2, [[home, encode("two")]]));

  assert.equal(await store.read(`/s/${session}/1/`), undefined);
  assert.deepEqual(await store.read(`/s/${session}/2/index.html`), encode("two"));

  const stale = await store.deliver(delivery(session, 2, []));

  assert.equal(stale.type, "refused");

  const bad = await store.deliver(delivery(session, 3, [["../x", encode("x")]]));

  assert.equal(bad.type, "refused");
  assert.deepEqual(await store.read(`/s/${session}/2/index.html`), encode("two"));
  assert.equal(await store.read(`/s/${other}/2/index.html`), undefined);
});

void test("idle sessions expire and discarded sessions are gone", async () => {
  const clock = { now: 0 };
  const store = createPreviewStore(memoryCache(), () => clock.now);

  await store.deliver(delivery(session, 1, [[home, encode("a")]]));

  await store.deliver(delivery(other, 1, [[home, encode("b")]]));

  clock.now = idleLimit - 1;
  assert.ok(await store.read(`/s/${session}/1/`));
  clock.now = idleLimit + 10;
  assert.equal(await store.read(`/s/${other}/1/`), undefined);
  assert.ok(await store.read(`/s/${session}/1/`));
  await store.discard(session);
  assert.equal(await store.read(`/s/${session}/1/`), undefined);
});

void test("preview pages cannot open popups or leave the frame", () => {
  const page = keepInside(
    '<!doctype html><a href="/a/" target="_top">a</a><form target="_blank"><button formtarget="_parent">b</button></form><template><a target="_blank">c</a></template>',
  );

  assert.ok(!page.includes("target"), page);
  assert.ok(page.includes('href="/a/"'));
});

void test("host responses follow the Rust route and header plan", async () => {
  const serve = createPreviewWorker("https://site.test/path", {
    host: encode("host-script"),
    sw: encode("worker-script"),
  });

  const page = await serve(new Request("https://preview.test/"));
  const pageText = await page.text();

  assert.equal(page.status, 200);
  assert.ok(pageText.includes('data-site="https://site.test"'));

  assert.ok(
    page.headers.get("Content-Security-Policy")?.includes("frame-ancestors https://site.test"),
  );

  const host = await serve(new Request("https://preview.test/host.js"));

  assert.equal(await host.text(), "host-script");

  const worker = await serve(new Request("https://preview.test/sw.js"));

  assert.equal(await worker.text(), "worker-script");

  const missing = await serve(new Request("https://preview.test/other"));

  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get("Cache-Control"), "no-store");
});
