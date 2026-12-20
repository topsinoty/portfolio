import assert from "node:assert/strict";
import { test } from "node:test";
import { encode, decode } from "../../foundation/src/index.ts";
import {
  connectWorkspace,
  createOverlay,
  head,
  memoryBase,
  type StoragePlatform,
  type Store,
} from "../src/index.ts";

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
