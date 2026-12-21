import assert from "node:assert/strict";
import { test } from "node:test";
import { encode, decode, fingerprint } from "@packages/core";
import { createOverlay, memoryBase } from "~/usr/lib/runtime/filesystem";
import { connectWorkspace } from "~/boot/workspace/record";
import { head } from "~/boot/workspace/stores";
import { httpBase } from "~/boot/workspace/http";
import type { StoragePlatform, Store } from "~/boot/workspace/types";

const unlock = () => undefined;

void test("a failed head switch leaves the previous complete revision recoverable on reopen", async () => {
  const data = new Map<string, Uint8Array>();
  let isFull = false;

  const store: Store = {
    backend: "opfs",
    read: (key) => Promise.resolve(data.get(key)),
    write(key, value) {
      if (isFull && key === head) {
        return Promise.reject(new Error("QUOTA"));
      }

      data.set(key, new Uint8Array(value));

      return Promise.resolve();
    },
    close: () => undefined,
  };

  const platform: StoragePlatform = {
    now: () => 1,
    id: () => crypto.randomUUID(),
    canLock: () => true,
    writerLock: () => Promise.resolve(unlock),
    onLeave: () => unlock,
    selectStore: () => Promise.resolve(store),
    hasSavedStore: () => data.has(head),
    freeBytes: () => Promise.resolve(50),
    rememberStore: () => undefined,
  };

  const base = {
    baseRelease: "a".repeat(64),
    baseCommit: "b".repeat(40),
  };

  const active = await connectWorkspace(base, platform);
  const empty = memoryBase(new Map());
  const fs = createOverlay(empty, active.options);

  await fs.write("/file", encode("first"));
  isFull = true;
  await assert.rejects(fs.write("/file", encode("second")), { message: "QUOTA" });
  active.close();
  const saved = await connectWorkspace(base, platform);
  const reopened = createOverlay(empty, saved.options);

  assert.equal(decode(await reopened.read("/file")), "first");
  assert.equal(saved.record().revision, 1);
  saved.close();
});

void test("HTTP base fetches checked files on demand and a scoped snapshot does not load package sources", async () => {
  const payload = encode("ok");
  const record = await fingerprint(payload);
  let requests = 0;

  const base = httpBase(
    [
      {
        path: "/srv/site/a",
        ...record,
      },
      {
        path: "/usr/src/large",
        ...record,
      },
    ],
    (path) => {
      requests += 1;

      return Promise.resolve(new Response(path.endsWith("/large") ? "no" : "ok"));
    },
  );

  const fs = createOverlay(base, { readOnly: true });
  const entries = await fs.list("/usr/src");

  assert.equal(entries.length, 1);
  assert.equal(requests, 0);
  const snapshot = await fs.snapshot(0, (path) => path.startsWith("/srv/site/"));

  assert.equal(snapshot.entries().length, 1);
  assert.equal(requests, 1);
  await assert.rejects(fs.read("/usr/src/large"), { message: "HASH_MISMATCH" });
  await assert.rejects(fs.write("/private", payload), { message: "READ_ONLY" });
});
