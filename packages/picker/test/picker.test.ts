import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createPicker,
  formatRecent,
  matchPositions,
  parseRecent,
  type Entry,
} from "@packages/picker";

function entry(label: string, kind = "file"): Entry {
  return {
    label,
    kind,
    value: label,
  };
}

const entries = [
  entry("/srv/site/content/site.json"),
  entry("site", "command"),
  entry("/home/visitor/notes.txt"),
  entry("terminal", "app"),
];

void test("letters must appear in order and spaces are ignored", () => {
  assert.deepEqual(matchPositions("terminal", "tml"), [0, 3, 7]);
  assert.deepEqual(matchPositions("terminal", "t m"), [0, 3]);
  assert.equal(matchPositions("terminal", "mt"), undefined);
});

void test("tighter matches rank first and recent use breaks ties", () => {
  const picker = createPicker(entries);
  const values = picker.filter("site").map((match) => match.entry.value);

  assert.deepEqual(values.slice(0, 2), ["site", "/srv/site/content/site.json"]);

  const recent = createPicker([entry("alpha.txt"), entry("alpha.md")], new Map([["alpha.txt", 9]]));

  assert.equal(recent.filter("alpha").at(0)?.entry.value, "alpha.txt");
});

void test("the match positions use the tightest window", () => {
  const [match] = createPicker([entry("a_x_ab")]).filter("ab");

  assert.deepEqual(match?.positions, [4, 5]);
});

void test("an empty query lists everything and selection only returns known entries", () => {
  const picker = createPicker(entries);

  assert.equal(picker.filter("").length, entries.length);
  assert.equal(picker.select("terminal")?.kind, "app");
  assert.equal(picker.select("/etc/passwd"), undefined);
});

void test("recent use round-trips through its file and keeps the newest", () => {
  const picker = createPicker(entries);

  picker.remember("terminal", 20);
  picker.remember("site", 10);
  const text = formatRecent(picker.recent(), 1);

  assert.equal(text, "20\tterminal");
  assert.deepEqual([...parseRecent(`${text}\nbroken\nx\ty`)], [["terminal", 20]]);
});
