import assert from "node:assert/strict";
import { test } from "node:test";
import { decode, encode, fingerprint } from "../../foundation/src/index.ts";
import {
  createFs,
  createOverlay,
  httpBase,
  memoryBase,
  type Edit,
  type StoredChange,
} from "../src/index.ts";

const renamed = "/moved/new";
const replacement = "new version";

void test("normalized paths, dotfiles and empty folders use a single case-sensitive namespace", async () => {
  const fs = createFs({
    "/a/z": encode("x"),
    "/a/.Bravo": encode("x"),
    "/a/.alpha": encode("x"),
  });

  await fs.mkdir("/a/Cat");
  const entries = await fs.list("/a");

  assert.deepEqual(
    entries.map((item) => item.name),
    [".alpha", ".Bravo", "Cat", "z"],
  );

  assert.equal(decode(await fs.read("/a/Cat/../.Bravo")), "x");
  assert.ok((await fs.stat("/a/.bravo")) === null);
  await assert.rejects(fs.read("/../a/z"), { message: "INVALID_PATH" });
  await assert.rejects(fs.read("a/z"), { message: "INVALID_PATH" });
  await assert.rejects(fs.write("/a/z/child", encode("x")), { message: "NOT_DIRECTORY" });
  await assert.rejects(fs.remove("/a"), { message: "NOT_EMPTY" });
  await assert.rejects(fs.rename("/a", "/a/b"), { message: "INVALID_RENAME" });
});

void test("deletions, overwrites and directory renames survive an overlay round trip", async () => {
  const source = encode("first");

  const base = memoryBase(
    new Map([
      ["/dir/file", source],
      ["/other", encode("other")],
    ]),
  );

  source.fill(0);
  let saved: ReadonlyArray<StoredChange> = [];

  const fs = createOverlay(base, {
    persist: (_expected, _revision, changes) => {
      saved = changes;

      return Promise.resolve();
    },
  });

  const older = await fs.snapshot();

  await fs.commit(0, [
    {
      type: "remove",
      path: "/dir/file",
    },
    {
      type: "remove",
      path: "/dir",
    },
    {
      type: "mkdir",
      path: "/dir",
    },
  ]);

  assert.deepEqual(await fs.list("/dir"), []);
  assert.equal(decode(older.read("/dir/file") ?? new Uint8Array()), "first");
  await fs.write("/dir/new", encode("new"));
  await fs.rename("/dir", "/moved");
  await fs.remove("/other");
  await fs.write("/other", encode(replacement));

  const restored = createOverlay(base, {
    changes: saved,
    revision: fs.status().revision,
  });

  assert.equal(decode(await restored.read(renamed)), "new");
  assert.ok((await restored.stat("/dir/file")) === null);
  assert.equal(decode(await restored.read("/other")), replacement);
  const copy = await restored.read("/other");

  copy.fill(0);
  assert.equal(decode(await restored.read("/other")), replacement);
  await restored.remove(renamed);
  assert.ok(restored.changes().every((item) => item.path !== renamed));
});

void test("partial and failed saves never affect the last complete revision", async () => {
  const barrier = Promise.withResolvers<undefined>();
  const fs = createOverlay(memoryBase(new Map()), { persist: () => barrier.promise });
  const value = encode("saved");

  const edits: Array<Edit> = [
    {
      value,
      type: "write",
      path: "/value",
    },
  ];

  const pending = fs.commit(0, edits);

  value.fill(0);
  edits.length = 0;
  const during = await fs.snapshot();

  assert.equal(during.read("/value"), undefined);
  await assert.rejects(fs.commit(0, []), { message: "REVISION_LOCKED" });
  barrier.resolve(undefined);
  assert.equal(await pending, 1);
  assert.equal(decode(await fs.read("/value")), "saved");

  await assert.rejects(
    fs.commit(1, [
      {
        value,
        type: "write",
        path: "/partial",
      },
      {
        type: "remove",
        path: "/missing",
      },
    ]),
  );

  assert.equal(fs.status().revision, 1);
  assert.ok((await fs.stat("/partial")) === null);

  const failure = createOverlay(memoryBase(new Map()), {
    persist: () => Promise.reject(new Error("QUOTA")),
  });

  await assert.rejects(failure.write("/full", value), { message: "QUOTA" });
  assert.equal(failure.status().revision, 0);
  assert.equal(failure.status().error, "QUOTA");
  assert.ok((await failure.stat("/full")) === null);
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
