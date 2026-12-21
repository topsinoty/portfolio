import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canonicalBytes,
  comparePaths,
  contentType,
  controlKey,
  cursorKeys,
  escapeCode,
  decode,
  encode,
  fingerprint,
  isFilePath,
  isDigits,
  normalize,
  plainText,
  readChecked,
} from "@packages/core";

void test("paths resolve within the root, while storage keys must already be canonical", () => {
  assert.equal(normalize("/x//./y/../a/"), "/x/a");
  assert.equal(normalize("../a", "/x"), "/a");

  for (const name of ["/a/../../escape", "/..", "/\0", "/a\\b"]) {
    assert.throws(() => normalize(name), { message: "INVALID_PATH" });
  }

  for (const name of ["/", "/a//b", "/../secret", "/a/", "/a%2fb", "/a?b", "/a#b", "a", "/a\nb"]) {
    assert.equal(isFilePath(name), false, name);
  }

  assert.ok(isFilePath("/home/visitor/notes 1.md"));
});

void test("canonical bytes, UTF-8 path order and SHA-256 agree with reference vectors", async () => {
  assert.equal(
    decode(
      canonicalBytes({
        b: 2,
        a: 1,
      }),
    ),
    '{"a":1,"b":2}',
  );

  const privateUse = "\u{E000}";

  assert.deepEqual(["𐀀", "a", privateUse, "_"].toSorted(comparePaths), ["_", "a", privateUse, "𐀀"]);

  assert.deepEqual(await fingerprint(encode("abc")), {
    sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    size: 3,
  });

  assert.throws(() => decode(Uint8Array.of(255)));
});

void test("short, excessive and corrupted streams never become installed bytes", async () => {
  const expected = await fingerprint(encode("abc"));

  assert.deepEqual(await readChecked(new Response("abc"), expected), encode("abc"));

  const invalid = ["a", "xyz", "abcd"];

  await Promise.all(
    invalid.map((text) => assert.rejects(readChecked(new Response(text), expected))),
  );

  await assert.rejects(readChecked(new Response("abc", { status: 404 }), expected));
});

void test("terminal and MIME rules come from core", () => {
  assert.deepEqual(encode(controlKey("C")), Uint8Array.of(3));
  assert.equal(isDigits("012345"), true);
  assert.equal(isDigits("12x"), false);
  assert.equal(cursorKeys.up, `${escapeCode}[A`);
  assert.equal(plainText, "text/plain; charset=utf-8");
  assert.equal(contentType("/style.css"), "text/css; charset=utf-8");
  assert.equal(contentType("/unknown"), "application/octet-stream");
});
