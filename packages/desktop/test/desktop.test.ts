import assert from "node:assert/strict";
import { test } from "node:test";
import { encode } from "../../foundation/src/index.ts";
import { createFs } from "../../fs/src/index.ts";
import { loadPicker, loadWm, merge, storageText, walkFiles, wmDefaults } from "../src/index.ts";

const system = "/etc/wm.toml";
const user = "/home/visitor/.config/wm.toml";
const defaults = 'gap = 12\nmin_width = 760\n\n[keys]\nmodifier = "Alt"\n';

void test("tables merge by key and lists replace", () => {
  assert.deepEqual(
    merge(
      {
        keys: {
          a: 1,
          b: 2,
        },
        list: [1, 2],
      },
      {
        keys: { b: 3 },
        list: [9],
      },
    ),
    {
      keys: {
        a: 1,
        b: 3,
      },
      list: [9],
    },
  );
});

void test("user settings override the system file", async () => {
  const fs = createFs({
    [system]: encode(defaults),
    [user]: encode('gap = 20\n[keys]\nmodifier = "Control"\n'),
  });

  const loaded = await loadWm(fs);

  assert.equal(loaded.problem, undefined);

  assert.deepEqual(loaded.value, {
    gap: 20,
    min_width: 760,
    keys: { modifier: "Control" },
  });
});

void test("a bad value keeps the last good settings and names the file and line", async () => {
  const last = {
    ...wmDefaults,
    gap: 8,
  };

  const fs = createFs({
    [system]: encode(defaults),
    [user]: encode("# mine\ngap = 500\n"),
  });

  const loaded = await loadWm(fs, last);

  assert.deepEqual(loaded.value, last);
  assert.ok(loaded.problem?.startsWith(`${user}:2: gap`), loaded.problem);

  const broken = createFs({ [user]: encode("gap = = 1") });
  const parsed = await loadPicker(broken);

  assert.equal(parsed.problem, undefined);
  const wm = await loadWm(broken);

  assert.ok(wm.problem?.startsWith(user), wm.problem);
});

void test("settings can never add unknown keys such as permissions", async () => {
  const fs = createFs({ [user]: encode("grant = true\n") });
  const loaded = await loadWm(fs);

  assert.ok(loaded.problem);
  assert.deepEqual(loaded.value, wmDefaults);
});

void test("the file walk skips hidden and kernel paths", async () => {
  const fs = createFs({
    "/home/visitor/a.txt": encode("a"),
    "/home/visitor/.secret": encode("s"),
    "/home/visitor/sub/b.txt": encode("b"),
  });

  const files = await walkFiles(fs, ["/home/visitor"], (path) => path.includes("/."));

  assert.deepEqual(files, ["/home/visitor/a.txt", "/home/visitor/sub/b.txt"]);
});

void test("the bar only states measured storage facts", () => {
  assert.equal(
    storageText({
      backend: "memory",
      revision: 0,
      readOnly: false,
    }),
    "Memory only",
  );

  assert.equal(
    storageText({
      backend: "opfs",
      revision: 2,
      readOnly: true,
    }),
    "Storage opfs, read only",
  );
});
