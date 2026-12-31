import assert from "node:assert/strict";
import * as z from "zod/mini";
import { save, system, window } from "./support/desktop.ts";
import { contract, ok, refused } from "./support/service.ts";

const demo = { application: "demo" };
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
const shownEvent = { tag: "shown" };
const closedEvent = { tag: "closed" };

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

function restoring(...windows: ReadonlyArray<Record<string, unknown>>) {
  return () => ok({ snapshot: { revision: "r7", windows } });
}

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
  "S04 S12: OpenDesktop is DENIED to any caller but the init, and opens nothing",
  async (open) => {
    const { imports, caller } = system();
    const manager = await open(imports);

    caller.roles = ["os.program#Program"];
    assert.deepEqual(await manager.call("OpenDesktop"), refused("DENIED"));
    assert.deepEqual(manager.calls, []);
  },
);

await contract(
  "display-manager",
  "os.displaymanager",
  "S13: Open starts the application with no arguments and leaves its window to the display server",
  async (open) => {
    const manager = await open(system().imports);

    await manager.call("OpenDesktop");
    const before = manager.calls.length;

    assert.deepEqual(await manager.call("Open", demo), ok());
    assert.deepEqual(manager.calls.slice(before), [
      { operation: "Spawn", input: { module: "demo", arguments: [] } },
    ]);
    assert.deepEqual(await manager.call("Open", { application: "gone" }), refused("MISSING"));
    assert.equal(names(manager.calls.slice(before)), "Spawn Spawn");
  },
);

await contract(
  "display-manager",
  "os.displaymanager",
  "D04 S12: OpenDesktop starts each window's application once, sends it shown, and keeps and reports the window of a missing one",
  async (open) => {
    const { answers, imports } = system();
    const windows = [{ ...window("w1"), application: "gone" }, window("w2")];

    answers.restore = () => ok({ snapshot: { revision: "r7", windows, focused: "w1" } });
    const manager = await open(imports);

    assert.deepEqual(await manager.call("OpenDesktop"), ok());
    assert.equal(names(manager.calls), "Restore Spawn Record Spawn Save Send");
    assert.deepEqual(inputs(manager.calls, "Record"), [
      { category: "desktop", detail: "gone of window w1 was not opened: refused MISSING" },
    ]);
    assert.deepEqual(saved(manager.calls), {
      revision: "r7",
      windows: [windows[0], { ...windows[1], process: "p1" }],
      focused: "w1",
    });
    assert.deepEqual(inputs(manager.calls, "Send"), [{ process: "p1", event: shownEvent }]);
    assert.deepEqual(await manager.call("OpenDesktop"), ok());
    assert.equal(manager.calls.length, 6);
  },
);

await contract(
  "display-manager",
  "os.displaymanager",
  "D03 S12: actions keep keys, geometry, stacking and focus, and a refused one changes nothing",
  async (open) => {
    const { answers, imports } = system();
    const manager = await open(imports);
    const frame = () => saved(manager.calls);

    answers.restore = restoring(window("w1"), window("w2"));
    await manager.call("OpenDesktop");
    await manager.call("Minimize", { key: "w1", minimized: true });
    await manager.call("Focus", { key: "w1" });
    assert.deepEqual(
      frame().windows.map((item) => item.key),
      ["w2", "w1"],
    );
    assert.equal(frame().windows.at(-1)?.minimized, false);
    assert.equal(frame().focused, "w1");

    const place = { x: -5, y: 7, width: 300, height: 200 };

    assert.deepEqual(await manager.call("Place", { key: "w1", ...place }), ok());
    assert.deepEqual(frame().windows.at(-1), { ...window("w1"), ...place, process: "p1" });

    const before = manager.calls.length;

    assert.deepEqual(
      await manager.call("Place", { key: "w1", ...place, width: 0 }),
      refused("INVALID"),
    );
    assert.equal(manager.calls.length, before);
    await manager.call("Minimize", { key: "w1", minimized: true });
    assert.equal(frame().focused, undefined);
  },
);

await contract(
  "display-manager",
  "os.displaymanager",
  "D01 S13: Close sends closed to the window's process, stops it and forgets the window",
  async (open) => {
    const { answers, imports } = system();
    const manager = await open(imports);

    answers.restore = restoring(window("w1"), window("w2"));
    await manager.call("OpenDesktop");
    const before = manager.calls.length;

    assert.deepEqual(await manager.call("Close", { key: "w1" }), ok());
    assert.equal(names(manager.calls.slice(before)), "Send Kill Save");
    assert.deepEqual(manager.calls[before]?.input, { process: "p1", event: closedEvent });
    assert.deepEqual(
      saved(manager.calls).windows.map((item) => item.key),
      ["w2"],
    );
    answers.restore = () => ok({ snapshot: saved(manager.calls) });
    assert.deepEqual(await manager.call("Close", { key: "w1" }), refused("MISSING"));
    answers.kill = () => refused("MISSING");
    assert.deepEqual(await manager.call("Close", { key: "w2" }), ok());
    assert.deepEqual(saved(manager.calls).windows, []);
  },
);

await contract(
  "display-manager",
  "os.displaymanager",
  "S13: Input goes to the window's process, and one that ended is started again and sent it once",
  async (open) => {
    const { answers, imports } = system();
    const manager = await open(imports);

    answers.restore = restoring(window("w1"));
    answers.send = ({ process, event }) => {
      const typed = z.object({ val: z.object({ text: z.string() }) }).safeParse(event);
      const text = typed.success ? typed.data.val.text : "";

      if (text === "full") {
        return refused("EXHAUSTED");
      }

      return process === "p1" && text === "late" ? refused("MISSING") : ok();
    };
    await manager.call("OpenDesktop");
    const before = manager.calls.length;
    const typed = { text: "ec", entered: false };

    assert.deepEqual(await manager.call("Input", { key: "w1", ...typed }), ok());
    assert.deepEqual(manager.calls.slice(before), [
      { operation: "Send", input: { process: "p1", event: { tag: "input", val: typed } } },
    ]);
    assert.deepEqual(
      await manager.call("Input", { key: "w1", ...typed, text: "full" }),
      refused("EXHAUSTED"),
    );

    const late = { text: "late", entered: true };

    assert.deepEqual(await manager.call("Input", { key: "w1", ...late }), ok());
    assert.equal(names(manager.calls.slice(before + 2)), "Send Spawn Save Send Send");
    assert.equal(saved(manager.calls).windows.at(0)?.process, "p2");
    assert.deepEqual(manager.calls.at(-1)?.input, {
      process: "p2",
      event: { tag: "input", val: late },
    });
  },
);

await contract(
  "display-manager",
  "os.displaymanager",
  "D04 S11: OpenDesktop starts no application twice when its commit is refused",
  async (open) => {
    const { answers, imports, conflict } = system();
    const manager = await open(imports);

    answers.restore = restoring(window("w1"));
    answers.save = () => refused("EXHAUSTED");
    assert.deepEqual(await manager.call("OpenDesktop"), refused("EXHAUSTED"));
    assert.deepEqual(await manager.call("Focus", { key: "w1" }), refused("CLOSED"));
    assert.deepEqual(inputs(manager.calls, "Send"), []);
    answers.save = save;
    conflict();
    assert.deepEqual(await manager.call("OpenDesktop"), ok());
    assert.equal(inputs(manager.calls, "Spawn").length, 1);
    assert.deepEqual(inputs(manager.calls, "Send"), [{ process: "p1", event: shownEvent }]);
  },
);

await contract(
  "display-manager",
  "os.displaymanager",
  "S11 S13 V02: an action on a window the display server committed is applied to that session",
  async (open) => {
    const { answers, imports, conflict } = system();
    const manager = await open(imports);

    answers.restore = restoring(window("w1"));
    await manager.call("OpenDesktop");
    answers.restore = () =>
      ok({
        snapshot: {
          revision: "r9",
          windows: [
            { ...window("w1"), process: "p1" },
            { ...window("w5"), process: "p9" },
          ],
        },
      });
    assert.deepEqual(await manager.call("Minimize", { key: "w5", minimized: true }), ok());
    assert.deepEqual(saved(manager.calls).windows.at(-1), {
      ...window("w5"),
      minimized: true,
      process: "p9",
    });

    answers.restore = () => ok();
    conflict();
    assert.deepEqual(await manager.call("Focus", { key: "w1" }), refused("MISSING"));
    assert.deepEqual(saved(manager.calls).windows, []);
    assert.deepEqual(inputs(manager.calls, "Kill").slice(-2), [
      { process: "p1" },
      { process: "p9" },
    ]);
  },
);
