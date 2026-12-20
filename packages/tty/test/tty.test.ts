import assert from "node:assert/strict";
import { test } from "node:test";
import { createTty } from "../src/index.ts";

void test("tty forwards output and input through its streams", () => {
  const output: Array<string> = [];
  const input: Array<string> = [];

  const tty = createTty({
    columns: 80,
    rows: 24,
    write: (value) => {
      output.push(value);
    },
    read: (value) => {
      input.push(value);
    },
  });

  tty.write("hello");
  tty.input("ls\n");
  assert.deepEqual(output, ["hello"]);
  assert.deepEqual(input, ["ls\n"]);

  assert.deepEqual(tty.size(), {
    columns: 80,
    rows: 24,
  });
});

void test("tty stops forwarding after close", () => {
  let writes = 0;

  const tty = createTty({
    columns: 80,
    rows: 24,
    write: () => {
      writes += 1;
    },
    read: () => undefined,
  });

  tty.close();
  tty.write("ignored");
  assert.equal(writes, 0);
  assert.equal(tty.closed(), true);
});
