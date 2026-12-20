import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { parse } from "smol-toml";
import { bundle } from "../../../scripts/tooling/index.ts";
import { createPrompt } from "../src/index.ts";

const escapeCode = "\u{1B}";

const defaults = {
  path: "/etc/prompt.toml",
  text: await readFile("os/etc/prompt.toml", "utf8"),
};

const state = {
  cwd: "/home/visitor/one/two/three/four",
  home: "/home/visitor",
  status: 1,
  duration: 2200,
  columns: 80,
  env: {
    PROFILE: "curious",
    ACCOUNT: "user",
  },
  workspace: {
    baseRelease: "abcdef01234567",
    backend: "memory",
    changes: 2,
  },
};

void test("prompt uses only facts from this invocation and merges overrides by key", () => {
  const prompt = createPrompt(parse);

  prompt.configure(
    [
      defaults,
      {
        path: "~/.config/prompt.toml",
        text: "[directory]\ntruncation_length = 2",
      },
    ],
    assert.fail,
  );

  const result = prompt.render(state);

  assert.equal(result.left, `…/three/four ✎2 curious 1 2.2s ${escapeCode}[31m$${escapeCode}[0m `);

  assert.equal(result.right, "user abcdef01 memory only");

  const small = prompt.render({
    cwd: "/home/visitor/$status",
    home: "/home/visitor",
    status: 0,
    duration: 100,
    columns: 80,
    env: {},
  });

  assert.equal(small.right, "");
  assert.equal(small.left, `~/$status ${escapeCode}[32m$${escapeCode}[0m `);
});

void test("bad settings report the source and line once and retain the last good prompt", () => {
  const prompt = createPrompt(parse);
  const errors: Array<string> = [];

  const report = (message: string) => {
    errors.push(message);
  };

  prompt.configure([defaults], report);
  const original = prompt.render(state);

  const bad = {
    path: "/home/visitor/.config/prompt.toml",
    text: "[changes]\nsymbol=5",
  };

  prompt.configure([bad], report);
  prompt.configure([bad], report);
  assert.equal(errors.length, 1);
  assert.ok(errors[0]?.includes(`${bad.path}:2`));
  assert.deepEqual(prompt.render(state), original);

  prompt.configure(
    [
      {
        ...bad,
        text: "[bad",
      },
    ],
    report,
  );

  assert.equal(errors.length, 2);
});

void test("prompt stays dependency-free, under five kilobytes and fast for repeated input", async () => {
  const code = await bundle("packages/prompt/src/index.ts");

  assert.ok(gzipSync(code).length < 5000);
  const prompt = createPrompt(parse);

  prompt.configure([defaults], assert.fail);
  const start = performance.now();

  for (let count = 0; count < 1000; count += 1) {
    prompt.render(state);
  }

  assert.ok((performance.now() - start) / 1000 < 5);
});
