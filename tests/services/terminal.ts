import assert from "node:assert/strict";
import { contract, ok, refused } from "./support/service.ts";

const shown = { tag: "shown" };
const closed = { tag: "closed" };
const started = ok({ process: "p1", thread: "t1" });

function typed(text: string, isEntered = true) {
  return { tag: "input", val: { text, entered: isEntered } };
}

function screen(text: string, line = "") {
  return { title: "Terminal", text, field: { label: "Command line", text: line } };
}

function draw(text: string, line = "") {
  return { operation: "Draw", input: { surface: screen(text, line) } };
}

function window(events: Array<unknown>, imports: Record<string, () => unknown> = {}) {
  return {
    Next: () => ok({ event: events.shift() ?? closed }),
    Draw: () => ok(),
    Recall: () => ok(),
    Spawn: () => started,
    Wait: () => ok({ end: "EXITED", code: 0, text: "" }),
    ...imports,
  };
}

type Calls = ReadonlyArray<{ operation: string }>;

function made(calls: Calls) {
  return calls.filter(({ operation }) => operation !== "Next");
}

const run = { arguments: [] };
const finished = ok({ code: 0, text: "" });

await contract(
  "terminal",
  "os.program",
  "D03: a terminal continues the text and the draft its window held",
  async (open) => {
    const held = screen("$ count\n", "ec");
    const terminal = await open(
      window([shown, typed("echo", false)], { Recall: () => ok({ surface: held }) }),
    );

    assert.deepEqual(await terminal.call("Run", run), finished);
    assert.deepEqual(made(terminal.calls), [
      { operation: "Recall", input: {} },
      draw("$ count\n", "ec"),
      draw("$ count\n", "echo"),
    ]);
  },
);

await contract(
  "terminal",
  "os.program",
  "S05: an entered line spawns its program with the words after its name, waits for it and shows its text and code",
  async (open) => {
    const terminal = await open(
      window([shown, typed("count  to ten")], {
        Wait: () => ok({ end: "EXITED", code: 3, text: "ten" }),
      }),
    );

    assert.deepEqual(await terminal.call("Run", run), finished);
    assert.deepEqual(made(terminal.calls).slice(2), [
      draw("$ count  to ten\n"),
      { operation: "Spawn", input: { module: "count", arguments: ["to", "ten"] } },
      { operation: "Wait", input: { process: "p1" } },
      draw("$ count  to ten\nten\nexit 3\n"),
    ]);
  },
);

await contract(
  "terminal",
  "os.program",
  "S05: a refused spawn and a killed program are shown, and an empty line spawns nothing",
  async (open) => {
    const spawns = [refused("MISSING"), started];
    const terminal = await open(
      window([shown, typed("nothing"), typed(""), typed("a")], {
        Spawn: () => spawns.shift(),
        Wait: () => ok({ end: "KILLED" }),
        Record: () => ok(),
      }),
    );

    assert.deepEqual(await terminal.call("Run", run), finished);
    assert.deepEqual(
      made(terminal.calls).at(-1),
      draw("$ nothing\nrefused MISSING\n$ \n$ a\nkilled\n"),
    );
    assert.equal(terminal.calls.filter(({ operation }) => operation === "Spawn").length, 2);
  },
);

await contract(
  "terminal",
  "os.program",
  "S13: closed ends Run with 0 before anything is drawn or spawned",
  async (open) => {
    const terminal = await open(window([closed]));

    assert.deepEqual(await terminal.call("Run", run), finished);
    assert.deepEqual(made(terminal.calls), []);
  },
);

await contract(
  "terminal",
  "os.program",
  "V02: a refused Draw ends Run with that refusal and spawns nothing",
  async (open) => {
    const terminal = await open(
      window([shown, typed("count")], { Draw: () => refused("EXHAUSTED") }),
    );

    assert.deepEqual(await terminal.call("Run", run), refused("EXHAUSTED"));
    assert.ok(terminal.calls.every(({ operation }) => operation !== "Spawn"));
  },
);

await contract(
  "terminal",
  "os.program",
  "D03 V02: a terminal that could not recall what its window held draws nothing over it",
  async (open) => {
    const terminal = await open(window([shown], { Recall: () => refused("EXHAUSTED") }));

    assert.deepEqual(await terminal.call("Run", run), refused("EXHAUSTED"));
    assert.ok(terminal.calls.every(({ operation }) => operation !== "Draw"));
  },
);
