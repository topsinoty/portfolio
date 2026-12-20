import assert from "node:assert/strict";
import { test } from "node:test";
import { escapeCode } from "../../core/src/index.ts";
import { createScreen, createTty, keyAction, runs } from "../src/index.ts";

function text(screen: ReturnType<typeof createScreen>) {
  return screen
    .lines()
    .map((line) => line.map((cell) => cell.char).join(""))
    .join("\n");
}

const bell = String.fromCodePoint(7);

const plain = {
  ctrlKey: false,
  altKey: false,
  metaKey: false,
};

void test("screen keeps known styles and drops unknown escape codes", () => {
  const screen = createScreen(20, 5);

  screen.write(
    `a${escapeCode}[1;31mb${escapeCode}[0mc${escapeCode}]0;title${bell}${escapeCode}[?25ld\n`,
  );

  assert.equal(text(screen), "abc0;titled\n");

  assert.deepEqual(runs(screen.lines()[0] ?? []).slice(0, 3), [
    {
      text: "a",
      style: "",
    },
    {
      text: "b",
      style: "bold fg-31",
    },
    {
      text: "c0;titled",
      style: "",
    },
  ]);
});

void test("screen handles carriage return, erase, cursor moves, wrap and clear", () => {
  const screen = createScreen(4, 3);

  screen.write("abcdef");
  assert.equal(text(screen), "abcd\nef");
  screen.write(`\rX${escapeCode}[K`);
  assert.equal(text(screen), "abcd\nX");
  screen.write(`${escapeCode}[2D${escapeCode}[1CY`);
  assert.equal(text(screen), "abcd\nXY");
  screen.write(`${escapeCode}[2J${escapeCode}[Hok`);
  assert.equal(text(screen), "ok\n");
});

void test("escape sequences split across writes are joined", () => {
  const screen = createScreen();

  screen.write(`a${escapeCode}[`);
  screen.write("1mb");
  assert.equal(runs(screen.lines()[0] ?? []).at(-1)?.style, "bold");
});

void test("scrollback keeps the last 5000 lines and reports dropped lines", () => {
  const screen = createScreen();

  screen.take();
  screen.write("x\n".repeat(6000));
  const { length } = screen.lines();

  assert.ok(length >= 5000, String(length));
  assert.ok(length <= 5100, String(length));
  assert.ok(screen.take().dropped > 0);
});

void test("tty routes keys, resize and interrupt to the attached program", () => {
  const screen = createScreen();
  const tty = createTty(screen);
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
  assert.equal(text(screen), "done");
  tty.dispose();
  tty.input("ignored");
  stdout.write("ignored");
  assert.equal(seen.length, 3);
  assert.equal(tty.closed(), true);
});

void test("keys map to terminal sequences and Ctrl+C copies a selection", () => {
  assert.deepEqual(
    keyAction(
      {
        ...plain,
        key: "ArrowUp",
      },
      false,
    ),
    {
      kind: "data",
      data: `${escapeCode}[A`,
    },
  );

  assert.deepEqual(
    keyAction(
      {
        ...plain,
        key: "c",
        ctrlKey: true,
      },
      false,
    ),
    { kind: "interrupt" },
  );

  assert.deepEqual(
    keyAction(
      {
        ...plain,
        key: "c",
        ctrlKey: true,
      },
      true,
    ),
    { kind: "ignore" },
  );

  assert.deepEqual(
    keyAction(
      {
        ...plain,
        key: "l",
        ctrlKey: true,
      },
      false,
    ),
    {
      kind: "data",
      data: "\f",
    },
  );

  assert.deepEqual(
    keyAction(
      {
        ...plain,
        key: "Shift",
      },
      false,
    ),
    { kind: "ignore" },
  );

  assert.deepEqual(
    keyAction(
      {
        ...plain,
        key: "1",
        altKey: true,
      },
      false,
    ),
    { kind: "ignore" },
  );
});

void test("keys typed before the program reads are kept in order", () => {
  const tty = createTty(createScreen());
  const seen: Array<string> = [];

  tty.input("c");
  tty.input("at");

  tty.attach().stdin.onData((value) => {
    seen.push(value);
  });

  tty.input(" x");
  assert.deepEqual(seen, ["c", "at", " x"]);
});
