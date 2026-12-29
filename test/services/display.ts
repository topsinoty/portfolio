import assert from "node:assert/strict";
import { surface, window } from "./support/desktop.ts";
import { contract, ok, refused } from "./support/service.ts";
import { store } from "./support/store.ts";

const manager = { process: "p1", roles: ["os.displaymanager#DisplayManager"] };
const roles = ["os.application#Application"];
const a = window("a");
const b = window("b");
const saved = { revision: "", windows: [b, { ...a, process: "p2" }], focused: "a" };

function setup() {
  const { stored, Get, Put } = store();
  const caller = { ...manager };
  const files = { checkpoint: () => ok({ revision: "files-1" }) };
  const storage = { put: Put };
  const imports = {
    Origin: () => ok({ ...caller, tick: 1 }),
    Get,
    Put: (value: unknown) => storage.put(value),
    Checkpoint: () => files.checkpoint(),
    Show: () => ok(),
  };

  return { stored, caller, files, storage, imports };
}

await contract(
  "display-server",
  "os.session",
  "S12 V02: only a complete frame is presented, in the order supplied",
  async (open) => {
    const session = await open(setup().imports);
    const incomplete = [
      { revision: "", windows: [a, a] },
      { revision: "", windows: [b, a], focused: "c" },
    ];

    for (const snapshot of incomplete) {
      assert.deepEqual(await session.call("Save", { snapshot }), refused("INVALID"));
    }

    assert.equal(session.calls.length, 0);
    await session.call("Save", { snapshot: saved });
    assert.deepEqual(
      session.calls.map(({ operation }) => operation),
      ["Checkpoint", "Put", "Show"],
    );
    assert.deepEqual(session.calls.at(-1), {
      operation: "Show",
      input: { views: [{ window: b }, { window: a }], focused: "a" },
    });
  },
);

await contract(
  "display-server",
  "os.display",
  "S12: a Draw commits and shows only the window of its process, and Recall returns what that holds",
  async (open) => {
    const { caller, imports } = setup();
    const display = await open(imports);
    const plain = { title: "Demo", text: "one" };
    const windows = [
      { ...b, process: "p3" },
      { ...a, process: "p2" },
    ];

    await display.call("Save", { snapshot: { ...saved, windows } }, "os.session");
    Object.assign(caller, { process: "p2", roles });
    assert.deepEqual(await display.call("Recall"), ok());
    assert.deepEqual(await display.call("Draw", { surface: surface("two") }), ok());
    assert.deepEqual(await display.call("Recall"), ok({ surface: surface("two") }));
    caller.process = "p3";
    assert.deepEqual(await display.call("Recall"), ok());
    display.calls.length = 0;
    assert.deepEqual(await display.call("Draw", { surface: plain }), ok());
    assert.deepEqual(
      display.calls.map(({ operation }) => operation),
      ["Get", "Checkpoint", "Put", "Show"],
    );
    assert.deepEqual(display.calls.at(-1)?.input, {
      views: [
        { window: b, surface: plain },
        { window: a, surface: surface("two") },
      ],
      focused: "a",
    });
  },
);

await contract(
  "display-server",
  "os.display",
  "S12 V02: a process without a window is MISSING, and a role the policy does not allow is DENIED",
  async (open) => {
    const { stored, caller, imports } = setup();
    const display = await open(imports);

    await display.call("Save", { snapshot: saved }, "os.session");
    const before = new Map(stored);

    assert.equal(before.size, 1);
    display.calls.length = 0;
    const attempts = [
      { process: "p3", roles, reason: "MISSING" },
      { process: "p2", roles: manager.roles, reason: "DENIED" },
    ];

    for (const { reason, ...origin } of attempts) {
      Object.assign(caller, origin);
      assert.deepEqual(await display.call("Draw", { surface: surface("") }), refused(reason));
      assert.deepEqual(await display.call("Recall"), refused(reason));
    }

    assert.deepEqual(display.calls, []);
    assert.deepEqual(stored, before);
  },
);

await contract(
  "display-server",
  "os.display",
  "S12 V02: a refused commit shows nothing and keeps what was held and by which process",
  async (open) => {
    const { stored, caller, files, storage, imports } = setup();
    const display = await open(imports);
    const { put } = storage;
    const { checkpoint } = files;

    await display.call("Save", { snapshot: saved }, "os.session");
    Object.assign(caller, { process: "p2", roles });
    await display.call("Draw", { surface: surface("held") });
    const before = new Map(stored);

    display.calls.length = 0;
    storage.put = () => refused("EXHAUSTED");
    assert.deepEqual(await display.call("Draw", { surface: surface("new") }), refused("EXHAUSTED"));
    Object.assign(caller, manager);
    assert.deepEqual(
      await display.call("Save", { snapshot: { revision: "", windows: [] } }, "os.session"),
      refused("EXHAUSTED"),
    );
    storage.put = put;
    files.checkpoint = () => refused("BUSY");
    Object.assign(caller, { process: "p2", roles });
    assert.deepEqual(await display.call("Draw", { surface: surface("new") }), refused("BUSY"));
    files.checkpoint = checkpoint;
    assert.ok(display.calls.every(({ operation }) => operation !== "Show"));
    assert.deepEqual(stored, before);
    assert.deepEqual(await display.call("Recall"), ok({ surface: surface("held") }));
  },
);
