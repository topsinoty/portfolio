import assert from "node:assert/strict";
import { test } from "node:test";
import { createTty } from "~/usr/lib/runtime/terminal";

void test("tty routes keys, resize and interrupt to the attached program", () => {
  const written: Array<string> = [];

  const tty = createTty({
    write(text) {
      written.push(text);
    },
    resize: () => undefined,
  });

  const { stdin, stdout } = tty.attach();
  const seen: Array<string> = [];

  stdin.onData((data) => {
    seen.push(data);
  });

  stdin.onResize((columns, rows) => {
    seen.push(`${String(columns)}x${String(rows)}`);
  });

  stdin.onInterrupt(() => {
    seen.push("^C");
  });

  tty.input("ls\r");
  tty.resize(100, 30);
  tty.interrupt();
  stdout.write("done");
  assert.deepEqual(seen, ["ls\r", "100x30", "^C"]);
  assert.deepEqual(written, ["done"]);
  tty.dispose();
  tty.input("ignored");
  stdout.write("ignored");
  assert.equal(seen.length, 3);
  assert.equal(tty.closed(), true);
});

void test("keys typed before the program reads are kept in order", () => {
  const tty = createTty({
    write: () => undefined,
    resize: () => undefined,
  });

  const seen: Array<string> = [];

  tty.input("c");
  tty.input("at");

  tty.attach().stdin.onData((value) => {
    seen.push(value);
  });

  tty.input(" x");
  assert.deepEqual(seen, ["c", "at", " x"]);
});
