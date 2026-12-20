import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { unzipSync } from "fflate";
import {
  changeSetSchema,
  collectChanges,
  renderPatch,
  zipChanges,
} from "../packages/release/src/index.ts";
import { git } from "../packages/core/node/index.ts";

const encode = (value: string) => new TextEncoder().encode(value);
const edited = "one\n2\nthree\n";
const page = "/srv/site/content/a.md";
const gone = "/srv/site/content/b.md";
const added = "/srv/site/content/c.md";

const base = new Map([
  [page, "one\ntwo\nthree\n"],
  [gone, "bye\n"],
]);

const { changes } = collectChanges([
  {
    type: "write",
    path: page,
    value: encode(edited),
  },
  {
    type: "remove",
    path: gone,
  },
  {
    type: "write",
    path: added,
    value: encode("new\n"),
  },
]);

void test("an exported patch applies to the base with git", async () => {
  const patch = await renderPatch(changes, (file) => Promise.resolve(base.get(file)));
  const folder = await mkdtemp(path.join(tmpdir(), "patch-"));
  const inside = (file: string) => path.join(folder, `os${file}`);

  try {
    await mkdir(path.join(folder, "os/srv/site/content"), { recursive: true });
    await Promise.all([...base].map(async ([file, text]) => writeFile(inside(file), text)));
    await writeFile(path.join(folder, "change.patch"), patch);
    await git("-C", folder, "init", "-q");
    await git("-C", folder, "apply", "change.patch");
    assert.equal(await readFile(inside(page), "utf8"), edited);
    assert.equal(await readFile(inside(added), "utf8"), "new\n");
    await assert.rejects(stat(inside(gone)));
  } finally {
    await rm(folder, {
      recursive: true,
      force: true,
    });
  }
});

void test("an exported archive lists the base, written files and deletions", () => {
  const set = changeSetSchema.parse({
    baseRelease: "a".repeat(64),
    baseCommit: "b".repeat(40),
    files: changes,
  });

  const archive = unzipSync(zipChanges(set));
  const listing: unknown = JSON.parse(new TextDecoder().decode(archive["changes.json"]));

  assert.deepEqual(listing, {
    baseCommit: "b".repeat(40),
    baseRelease: "a".repeat(64),
    deleted: [`os${gone}`],
    written: [`os${page}`, `os${added}`],
  });

  assert.deepEqual(Object.keys(archive), [`files/os${page}`, `files/os${added}`, "changes.json"]);
});
