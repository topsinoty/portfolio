import assert from "node:assert/strict";
import { test } from "node:test";
import { canonicalBytes, encode, sha256 } from "../../foundation/src/index.ts";
import { createManifest } from "../../release/src/index.ts";
import { createSiteWorker, type ReleaseStore } from "../src/index.ts";

const policy = "content-security-policy";
const robots = "x-robots-tag";
const cache = "cache-control";

const origins = {
  preview: "https://preview.test",
  runner: "https://runner.test",
  auth: "https://auth.test",
};

const site = "https://site.test";

async function bodyAt(worker: { fetch: (request: Request) => Promise<Response> }, path: string) {
  const response = await worker.fetch(new Request(site + path));

  return response.text();
}

async function release(files: Record<string, string>, data: Map<string, Uint8Array>) {
  const payload = new Map(Object.entries(files).map(([path, text]) => [path, encode(text)]));
  const releaseId = await sha256(canonicalBytes(files));

  const manifest = await createManifest(payload, {
    releaseId,
    commit: "a".repeat(40),
    sourceDateEpoch: 0,
  });

  for (const [path, bytes] of payload) {
    data.set(`/releases/${releaseId}${path}`, bytes);
  }

  data.set(`/releases/${releaseId}/manifest.json`, canonicalBytes(manifest));

  return releaseId;
}

function memoryStore(data: Map<string, Uint8Array>): ReleaseStore {
  return {
    read: (path) => Promise.resolve(data.get(path)),
    write(path, bytes) {
      data.set(path, bytes);

      return Promise.resolve();
    },
  };
}

void test("public paths follow the pointer and release paths stay immutable", async () => {
  const data = new Map<string, Uint8Array>();
  const worker = createSiteWorker(memoryStore(data), origins);

  const one = await release(
    {
      "/index.html": "one",
      "/dev/index.html": "dev",
    },
    data,
  );

  const two = await release({ "/index.html": "two" }, data);

  const empty = await worker.fetch(new Request(`${site}/`));

  assert.equal(empty.status, 503);
  await worker.publish(one);
  const first = await worker.fetch(new Request(`${site}/`));

  assert.equal(await first.text(), "one");
  assert.equal(first.headers.get(cache), "no-cache");
  assert.ok(first.headers.get(policy)?.includes("frame-ancestors 'none'"));
  assert.ok(first.headers.get(policy)?.includes(origins.preview));
  assert.ok(!first.headers.has(robots));
  await worker.publish(two);
  assert.equal(await bodyAt(worker, "/"), "two");
  const archived = await worker.fetch(new Request(`${site}/releases/${one}/index.html`));

  assert.equal(await archived.text(), "one");
  assert.ok(archived.headers.get(cache)?.includes("immutable"));
  assert.equal(archived.headers.get(robots), "noindex");
  const surprise = await worker.fetch(new Request(`${site}/r/anything-at-all`));

  assert.equal(surprise.status, 302);
  assert.equal(surprise.headers.get("location"), "/curious/");
  assert.equal(surprise.headers.get(robots), "noindex");
  const gone = await worker.fetch(new Request(`${site}/dev/`));

  assert.equal(gone.status, 404);
  assert.equal(gone.headers.get(robots), "noindex");
  assert.ok(gone.headers.get(policy));
  const pointer = await worker.fetch(new Request(`${site}/_build.json`));

  assert.equal(pointer.headers.get(cache), "no-store");
  await worker.rollback(one);
  assert.equal(await worker.current(), one);
  assert.equal(await bodyAt(worker, "/dev/"), "dev");
});

void test("a tampered or incomplete release never goes live", async () => {
  const data = new Map<string, Uint8Array>();
  const worker = createSiteWorker(memoryStore(data), origins);
  const one = await release({ "/index.html": "one" }, data);

  const two = await release(
    {
      "/index.html": "two",
      "/a.css": "a",
    },
    data,
  );

  await worker.publish(one);
  data.set(`/releases/${two}/index.html`, encode("tampered"));
  await assert.rejects(worker.publish(two), new Error("RELEASE_VERIFY_FAILED"));
  data.set(`/releases/${two}/index.html`, encode("two"));
  data.delete(`/releases/${two}/a.css`);
  await assert.rejects(worker.publish(two), new Error("RELEASE_VERIFY_FAILED"));
  await assert.rejects(worker.rollback("f".repeat(64)), new Error("RELEASE_NOT_FOUND"));
  assert.equal(await worker.current(), one);
  const missing = await worker.fetch(new Request(`${site}/releases/${two}/a.css`));

  assert.equal(missing.status, 404);
  const post = await worker.fetch(new Request(`${site}/`, { method: "POST" }));

  assert.equal(post.status, 405);
  assert.ok(post.headers.get("x-content-type-options"));
});
