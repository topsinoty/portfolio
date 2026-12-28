import assert from "node:assert/strict";
import * as z from "zod/mini";
import { role } from "./support/desktop.ts";
import { contract, ok, refused } from "./support/service.ts";

const opened = z.object({ ok: z.object({ key: z.string() }) });
const windows = z.array(
  z.object({
    key: z.string(),
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number(),
    minimized: z.boolean(),
  }),
);
const terminals = z.array(z.object({ windowKey: z.string(), input: z.string() }));
const shown = z.object({ windows, terminals, focused: z.optional(z.string()) });

const imports = { Restore: () => ok(), Save: () => ok(), Present: () => ok() };

function key(answer: unknown) {
  return opened.parse(answer).ok;
}

await contract(
  "display-manager",
  "os.displaymanager",
  "D03 S12: actions keep keys, geometry, stacking, focus and drafts, and a refused one changes nothing",
  async (open) => {
    const manager = await open(imports);
    const frame = () => shown.parse(manager.calls.at(-1)?.input);

    assert.deepEqual(await manager.call("Open", { role, terminal: true }), refused("CLOSED"));
    assert.deepEqual(await manager.call("OpenDesktop"), ok());

    const first = key(await manager.call("Open", { role, terminal: true }));
    const second = key(await manager.call("Open", { role, terminal: false }));

    assert.notEqual(first.key, second.key);
    assert.equal(frame().focused, second.key);
    assert.deepEqual(await manager.call("Draft", { ...first, input: "ec" }), ok());
    await manager.call("Minimize", { ...first, minimized: true });
    assert.equal(frame().focused, second.key);
    await manager.call("Focus", first);
    assert.deepEqual(
      frame().windows.map((window) => window.key),
      [second.key, first.key],
    );
    assert.equal(frame().windows.at(-1)?.minimized, false);
    assert.equal(frame().focused, first.key);

    const place = { x: -5, y: 7, width: 300, height: 200 };

    assert.deepEqual(await manager.call("Place", { ...first, ...place }), ok());
    assert.deepEqual(frame().windows.at(-1), { ...first, ...place, minimized: false });
    assert.deepEqual(frame().terminals, [{ windowKey: first.key, input: "ec" }]);

    const before = manager.calls.length;

    assert.deepEqual(
      await manager.call("Place", { ...first, ...place, width: 0 }),
      refused("INVALID"),
    );
    assert.deepEqual(await manager.call("Draft", { ...second, input: "x" }), refused("MISSING"));
    assert.equal(manager.calls.length, before);
    await manager.call("Minimize", { ...first, minimized: true });
    assert.equal(frame().focused, undefined);
  },
);

await contract(
  "display-manager",
  "os.displaymanager",
  "D03: closing removes the terminal, and a new window never takes an open window's key",
  async (open) => {
    const manager = await open(imports);
    const frame = () => shown.parse(manager.calls.at(-1)?.input);

    await manager.call("OpenDesktop");
    const first = key(await manager.call("Open", { role, terminal: true }));
    const second = key(await manager.call("Open", { role, terminal: true }));

    assert.deepEqual(await manager.call("Close", first), ok());
    assert.deepEqual(await manager.call("Close", first), refused("MISSING"));
    assert.deepEqual(
      frame().terminals.map((terminal) => terminal.windowKey),
      [second.key],
    );
    assert.equal(frame().focused, second.key);

    const third = key(await manager.call("Open", { role, terminal: false }));

    assert.notEqual(third.key, second.key);
  },
);

await contract(
  "display-manager",
  "os.displaymanager",
  "D03 V02: an action whose commit is refused is never shown",
  async (open) => {
    const save = { serve: imports.Save };
    const manager = await open({ ...imports, Save: () => save.serve() });

    await manager.call("OpenDesktop");
    save.serve = () => refused("EXHAUSTED");
    assert.deepEqual(await manager.call("Open", { role, terminal: true }), refused("EXHAUSTED"));
    assert.equal(manager.calls.at(-1)?.operation, "Save");
    save.serve = imports.Save;
    await manager.call("Open", { role, terminal: false });
    const frame = shown.parse(manager.calls.at(-1)?.input);

    assert.equal(frame.windows.length, 1);
    assert.deepEqual(frame.terminals, []);
  },
);
