import assert from "node:assert/strict";
import * as z from "zod/mini";
import { window } from "./support/desktop.ts";
import { contract, ok, refused } from "./support/service.ts";

const demo = { application: "demo" };
const opened = z.object({ ok: z.object({ key: z.string() }) });
const placed = z.looseObject({
  key: z.string(),
  minimized: z.boolean(),
  process: z.optional(z.string()),
});
const snapshot = z.object({
  revision: z.string(),
  windows: z.array(placed),
  focused: z.optional(z.string()),
});
const shown = z.object({ snapshot });

type Answer = (input: Record<string, unknown>) => unknown;

const save: Answer = () => ok({ revision: "r1" });

function key(answer: unknown) {
  return opened.parse(answer).ok;
}

function system() {
  const started = { count: 0 };

  function start() {
    started.count += 1;

    return ok({ process: `p${String(started.count)}` });
  }

  const answers: Record<"restore" | "save" | "open" | "input" | "cancel", Answer> = {
    restore: () => ok(),
    save,
    open: ({ application }) => (application === "gone" ? refused("MISSING") : start()),
    input: () => ok(),
    cancel: () => ok(),
  };
  const imports: Record<string, Answer> = {
    Restore: (input) => answers.restore(input),
    Save: (input) => answers.save(input),
    Open: (input) => answers.open(input),
    Show: () => ok(),
    Input: (input) => answers.input(input),
    Cancel: (input) => answers.cancel(input),
  };

  function conflict() {
    answers.save = () => {
      answers.save = save;

      return refused("CONFLICT");
    };
  }

  return { answers, imports, conflict };
}

type Calls = ReadonlyArray<{ operation: string; input: unknown }>;

function names(calls: Calls) {
  return calls.map(({ operation }) => operation).join(" ");
}

function inputs(calls: Calls, operation: string) {
  return calls.filter((call) => call.operation === operation).map(({ input }) => input);
}

function saved(calls: Calls) {
  return shown.parse(inputs(calls, "Save").at(-1)).snapshot;
}

await contract(
  "display-manager",
  "os.displaymanager",
  "D03 S12: actions keep keys, geometry, stacking and focus, and a refused one changes nothing",
  async (open) => {
    const manager = await open(system().imports);
    const frame = () => saved(manager.calls);

    assert.deepEqual(await manager.call("OpenDesktop"), ok());

    const first = key(await manager.call("Open", demo));
    const second = key(await manager.call("Open", demo));

    assert.notEqual(first.key, second.key);
    assert.equal(frame().focused, second.key);
    assert.equal(frame().revision, "r1");
    await manager.call("Minimize", { ...first, minimized: true });
    assert.equal(frame().focused, second.key);
    await manager.call("Focus", first);
    assert.deepEqual(
      frame().windows.map((item) => item.key),
      [second.key, first.key],
    );
    assert.equal(frame().windows.at(-1)?.minimized, false);
    assert.equal(frame().focused, first.key);

    const place = { x: -5, y: 7, width: 300, height: 200 };

    assert.deepEqual(await manager.call("Place", { ...first, ...place }), ok());
    assert.deepEqual(frame().windows.at(-1), {
      ...first,
      ...place,
      ...demo,
      minimized: false,
      process: "p1",
    });

    const before = manager.calls.length;

    assert.deepEqual(
      await manager.call("Place", { ...first, ...place, width: 0 }),
      refused("INVALID"),
    );
    assert.deepEqual(await manager.call("Focus", { key: "none" }), refused("MISSING"));
    assert.equal(manager.calls.length, before);
    await manager.call("Minimize", { ...first, minimized: true });
    assert.equal(frame().focused, undefined);
  },
);

await contract(
  "display-manager",
  "os.displaymanager",
  "D03: every action is CLOSED and starts nothing before the desktop is open",
  async (open) => {
    const manager = await open(system().imports);
    const named = { key: "w1" };

    assert.deepEqual(await manager.call("Open", demo), refused("CLOSED"));
    assert.deepEqual(await manager.call("Focus", named), refused("CLOSED"));
    assert.deepEqual(await manager.call("Close", named), refused("CLOSED"));
    assert.deepEqual(
      await manager.call("Input", { ...named, text: "a", entered: false }),
      refused("CLOSED"),
    );
    assert.deepEqual(manager.calls, []);
  },
);

await contract(
  "display-manager",
  "os.displaymanager",
  "D01 S13: closing cancels the application, and a new window never takes an open window's key",
  async (open) => {
    const { answers, imports } = system();
    const manager = await open(imports);

    await manager.call("OpenDesktop");
    const first = key(await manager.call("Open", demo));
    const second = key(await manager.call("Open", demo));

    assert.deepEqual(await manager.call("Close", first), ok());
    assert.equal(names(manager.calls.slice(-2)), "Cancel Save");
    assert.deepEqual(await manager.call("Close", first), refused("MISSING"));
    assert.deepEqual(inputs(manager.calls, "Cancel"), [{ process: "p1" }]);
    assert.deepEqual(
      saved(manager.calls).windows.map((item) => item.key),
      [second.key],
    );
    assert.equal(saved(manager.calls).focused, second.key);

    const third = key(await manager.call("Open", demo));

    assert.notEqual(third.key, second.key);
    answers.cancel = () => refused("MISSING");
    assert.deepEqual(await manager.call("Close", third), ok());
  },
);

await contract(
  "display-manager",
  "os.displaymanager",
  "S13: a window is saved with its process before its application is shown",
  async (open) => {
    const { imports } = system();
    const manager = await open(imports);

    await manager.call("OpenDesktop");
    assert.equal(names(manager.calls), "Restore Save");
    await manager.call("Open", demo);
    assert.equal(names(manager.calls.slice(2)), "Open Save Show");
    assert.deepEqual(inputs(manager.calls, "Open"), [demo]);
    assert.equal(saved(manager.calls).windows.at(0)?.process, "p1");
    assert.deepEqual(inputs(manager.calls, "Show"), [{ process: "p1" }]);

    assert.deepEqual(await manager.call("Open", { application: "gone" }), refused("MISSING"));
    assert.equal(manager.calls.at(-1)?.operation, "Open");
    assert.equal(manager.calls.length, 6);
  },
);

await contract(
  "display-manager",
  "os.displaymanager",
  "D04 S12: OpenDesktop opens every application once and keeps the window of a missing one",
  async (open) => {
    const { answers, imports } = system();
    const windows = [{ ...window("w1"), application: "gone" }, window("w2")];

    answers.restore = () => ok({ snapshot: { revision: "r7", windows, focused: "w1" } });
    const manager = await open(imports);

    assert.deepEqual(await manager.call("OpenDesktop"), ok());
    assert.equal(names(manager.calls), "Restore Open Open Save Show");
    assert.deepEqual(saved(manager.calls), {
      revision: "r7",
      windows: [windows[0], { ...windows[1], process: "p1" }],
      focused: "w1",
    });
    assert.deepEqual(inputs(manager.calls, "Show"), [{ process: "p1" }]);
    assert.deepEqual(await manager.call("OpenDesktop"), ok());
    assert.equal(manager.calls.length, 5);
    await manager.call("Input", { key: "w1", text: "a", entered: false });
    assert.equal(names(manager.calls.slice(5)), "Open");
  },
);

await contract(
  "display-manager",
  "os.displaymanager",
  "D04 S11: OpenDesktop starts no application twice when its commit is refused",
  async (open) => {
    const { answers, imports, conflict } = system();
    const manager = await open(imports);

    answers.restore = () => ok({ snapshot: { revision: "r7", windows: [window("w1")] } });
    answers.save = () => refused("EXHAUSTED");
    assert.deepEqual(await manager.call("OpenDesktop"), refused("EXHAUSTED"));
    assert.deepEqual(await manager.call("Focus", { key: "w1" }), refused("CLOSED"));
    assert.deepEqual(inputs(manager.calls, "Show"), []);
    conflict();
    assert.deepEqual(await manager.call("OpenDesktop"), ok());
    assert.equal(inputs(manager.calls, "Open").length, 1);
    assert.deepEqual(inputs(manager.calls, "Show"), [{ process: "p1" }]);
  },
);

await contract(
  "display-manager",
  "os.displaymanager",
  "S13: Input goes to the window's process, and one that ended is opened again and sent it once",
  async (open) => {
    const { answers, imports } = system();
    const manager = await open(imports);

    answers.input = ({ process, text }) => {
      if (text === "full") {
        return refused("EXHAUSTED");
      }

      return process === "p1" && text === "late" ? refused("MISSING") : ok();
    };

    const typed = { text: "ec", entered: false };

    await manager.call("OpenDesktop");
    const first = key(await manager.call("Open", demo));
    const before = manager.calls.length;

    assert.deepEqual(await manager.call("Input", { ...first, ...typed }), ok());
    assert.deepEqual(manager.calls.slice(before), [
      { operation: "Input", input: { process: "p1", ...typed } },
    ]);
    assert.deepEqual(
      await manager.call("Input", { ...first, ...typed, text: "full" }),
      refused("EXHAUSTED"),
    );
    assert.equal(manager.calls.length, before + 2);

    const late = { text: "late", entered: true };

    assert.deepEqual(await manager.call("Input", { ...first, ...late }), ok());
    assert.equal(names(manager.calls.slice(before + 2)), "Input Open Save Show Input");
    assert.equal(saved(manager.calls).windows.at(0)?.process, "p2");
    assert.deepEqual(manager.calls.at(-1)?.input, { process: "p2", ...late });
    assert.deepEqual(await manager.call("Input", { key: "none", ...late }), refused("MISSING"));
  },
);

await contract(
  "display-manager",
  "os.displaymanager",
  "D03 V02: an action whose commit is refused is never shown",
  async (open) => {
    const { answers, imports } = system();
    const manager = await open(imports);

    await manager.call("OpenDesktop");
    answers.save = () => refused("EXHAUSTED");
    assert.deepEqual(await manager.call("Open", demo), refused("EXHAUSTED"));
    assert.deepEqual(manager.calls.at(-1), { operation: "Cancel", input: { process: "p1" } });
    assert.deepEqual(inputs(manager.calls, "Show"), []);
    answers.save = save;
    await manager.call("Open", demo);
    assert.deepEqual(
      saved(manager.calls).windows.map(({ process }) => process),
      ["p2"],
    );
  },
);

await contract(
  "display-manager",
  "os.displaymanager",
  "S11 V02: an action refused CONFLICT is applied again to the session that replaced it",
  async (open) => {
    const { answers, imports, conflict } = system();
    const manager = await open(imports);

    await manager.call("OpenDesktop");
    const first = key(await manager.call("Open", demo));

    conflict();
    const before = manager.calls.length;
    const second = key(await manager.call("Open", demo));

    assert.equal(second.key, first.key);
    assert.equal(names(manager.calls.slice(before)), "Open Save Restore Cancel Save Show");
    assert.deepEqual(inputs(manager.calls, "Cancel"), [{ process: "p1" }]);
    assert.deepEqual(
      saved(manager.calls).windows.map(({ process }) => process),
      ["p2"],
    );

    answers.restore = () =>
      ok({ snapshot: { revision: "r9", windows: [window(second.key), window("w5")] } });
    conflict();
    assert.deepEqual(await manager.call("Focus", second), ok());
    assert.deepEqual(saved(manager.calls), {
      revision: "r9",
      windows: [window("w5"), { ...window(second.key), process: "p2" }],
      focused: second.key,
    });
    assert.equal(inputs(manager.calls, "Cancel").length, 1);

    answers.restore = () => ok();
    conflict();
    assert.deepEqual(
      await manager.call("Minimize", { ...second, minimized: true }),
      refused("MISSING"),
    );
    assert.equal(manager.calls.at(-1)?.operation, "Save");
    assert.deepEqual(saved(manager.calls).windows, []);
    assert.deepEqual(inputs(manager.calls, "Cancel").at(-1), { process: "p2" });
  },
);
