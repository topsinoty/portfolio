import assert from "node:assert/strict";
import { contract, ok, refused } from "./support/service.ts";

const imports = {
  Draw: () => ok(),
  Recall: () => ok(),
  Launch: () => ok({ process: "p1" }),
  Open: () => refused("MISSING"),
};

function screen(text: string, line = "") {
  return { title: "Terminal", text, field: { label: "Command line", text: line } };
}

function draw(text: string, line = "") {
  return { operation: "Draw", input: { surface: screen(text, line) } };
}

await contract(
  "terminal",
  "os.application",
  "D03: a terminal continues the text and the draft its window held, and launches nothing",
  async (open) => {
    const held = screen("$ count\n", "ec");
    const fresh = await open(imports);
    const terminal = await open({ ...imports, Recall: () => ok({ surface: held }) });

    assert.deepEqual(await fresh.call("Show"), ok());
    assert.deepEqual(fresh.calls, [{ operation: "Recall", input: {} }, draw("")]);
    assert.deepEqual(await terminal.call("Show"), ok());
    assert.deepEqual(terminal.calls, [{ operation: "Recall", input: {} }, draw("$ count\n", "ec")]);
    await terminal.call("Input", { text: "echo", entered: false });
    assert.deepEqual(terminal.calls.at(-1), draw("$ count\n", "echo"));
  },
);

await contract(
  "terminal",
  "os.application",
  "D01 S05: an entered line returns while its program runs, the next one waits in the field, and Finish reports once",
  async (open) => {
    const terminal = await open(imports);

    await terminal.call("Show");
    terminal.calls.length = 0;
    assert.deepEqual(await terminal.call("Input", { text: "count  to ten", entered: true }), ok());
    assert.deepEqual(await terminal.call("Input", { text: "next", entered: true }), ok());
    assert.deepEqual(await terminal.call("Finish", { process: "p2", code: 0 }), ok());
    assert.deepEqual(await terminal.call("Finish", { process: "p1", code: 3, text: "ten" }), ok());
    assert.deepEqual(await terminal.call("Finish", { process: "p1", code: 3 }), ok());
    assert.deepEqual(terminal.calls, [
      draw("$ count  to ten\n"),
      { operation: "Launch", input: { program: "count", arguments: ["to", "ten"] } },
      draw("$ count  to ten\n", "next"),
      draw("$ count  to ten\nten\nexit 3\n", "next"),
    ]);
  },
);

await contract(
  "terminal",
  "os.application",
  "S05: a refused launch and a program that was refused or interrupted are shown, and the next line runs",
  async (open) => {
    const loader = { launch: () => refused("MISSING") };
    const terminal = await open({ ...imports, Launch: () => loader.launch() });

    await terminal.call("Show");
    assert.deepEqual(await terminal.call("Input", { text: "nothing", entered: true }), ok());
    assert.deepEqual(terminal.calls.at(-1), draw("$ nothing\nrefused MISSING\n"));
    assert.deepEqual(await terminal.call("Input", { text: "", entered: true }), ok());

    const before = "$ nothing\nrefused MISSING\n$ \n";

    assert.deepEqual(terminal.calls.at(-1), draw(before));
    assert.equal(terminal.calls.filter(({ operation }) => operation === "Launch").length, 1);
    loader.launch = imports.Launch;
    await terminal.call("Input", { text: "a", entered: true });
    await terminal.call("Finish", { process: "p1", reason: "DENIED" });
    assert.deepEqual(terminal.calls.at(-1), draw(`${before}$ a\nrefused DENIED\n`));
    await terminal.call("Input", { text: "b", entered: true });
    await terminal.call("Finish", { process: "p1", outcome: "UNKNOWN" });
    assert.deepEqual(
      terminal.calls.at(-1),
      draw(`${before}$ a\nrefused DENIED\n$ b\ninterrupted UNKNOWN\n`),
    );
  },
);

await contract(
  "terminal",
  "os.application",
  "V02: a refused Draw is returned, launches nothing and leaves what the terminal holds as it was",
  async (open) => {
    const display = { draw: () => refused("EXHAUSTED") };
    const terminal = await open({
      ...imports,
      Recall: () => ok({ surface: screen("$ old\n", "ec") }),
      Draw: () => display.draw(),
    });

    assert.deepEqual(await terminal.call("Show"), refused("EXHAUSTED"));
    assert.deepEqual(
      await terminal.call("Input", { text: "count", entered: true }),
      refused("EXHAUSTED"),
    );
    assert.deepEqual(terminal.calls.at(-1), draw("$ old\n$ count\n"));
    display.draw = imports.Draw;
    await terminal.call("Input", { text: "a", entered: true });
    assert.deepEqual(terminal.calls.at(-2), draw("$ old\n$ a\n"));
    display.draw = () => refused("EXHAUSTED");
    assert.deepEqual(
      await terminal.call("Finish", { process: "p1", code: 0 }),
      refused("EXHAUSTED"),
    );
    display.draw = imports.Draw;
    await terminal.call("Input", { text: "b", entered: true });
    assert.deepEqual(terminal.calls.slice(-2), [
      draw("$ old\n$ a\n$ b\n"),
      { operation: "Launch", input: { program: "b", arguments: [] } },
    ]);
  },
);

await contract(
  "terminal",
  "os.application",
  "D03 V02: a terminal that could not recall what its window held draws nothing over it",
  async (open) => {
    const display = { recall: () => refused("EXHAUSTED") };
    const terminal = await open({ ...imports, Recall: () => display.recall() });

    assert.deepEqual(await terminal.call("Show"), refused("EXHAUSTED"));
    assert.deepEqual(
      await terminal.call("Input", { text: "a", entered: false }),
      refused("EXHAUSTED"),
    );
    assert.ok(terminal.calls.every(({ operation }) => operation === "Recall"));
    display.recall = () => ok({ surface: screen("$ old\n") });
    assert.deepEqual(await terminal.call("Input", { text: "a", entered: false }), ok());
    assert.deepEqual(terminal.calls.at(-1), draw("$ old\n", "a"));
  },
);

await contract(
  "terminal",
  "os.application",
  "S05 S13: a name no program carries opens the application of that name",
  async (open) => {
    const terminal = await open({
      ...imports,
      Launch: () => refused("MISSING"),
      Open: () => ok({ key: "w2" }),
    });

    await terminal.call("Show");
    assert.deepEqual(await terminal.call("Input", { text: "counter", entered: true }), ok());
    assert.deepEqual(terminal.calls.slice(-3), [
      draw("$ counter\n"),
      { operation: "Launch", input: { program: "counter", arguments: [] } },
      { operation: "Open", input: { application: "counter" } },
    ]);
  },
);
