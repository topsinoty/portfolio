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

const save = () => ok({ revision: "r1" });
const imports = { Restore: () => ok(), Save: save, Present: () => ok() };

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
    const store: { serve: () => unknown } = { serve: imports.Save };
    const manager = await open({ ...imports, Save: () => store.serve() });

    await manager.call("OpenDesktop");
    store.serve = () => refused("EXHAUSTED");
    assert.deepEqual(await manager.call("Open", { role, terminal: true }), refused("EXHAUSTED"));
    assert.equal(manager.calls.at(-1)?.operation, "Save");
    store.serve = imports.Save;
    await manager.call("Open", { role, terminal: false });
    const frame = shown.parse(manager.calls.at(-1)?.input);

    assert.equal(frame.windows.length, 1);
    assert.deepEqual(frame.terminals, []);
  },
);

const transcribed = z.object({ transcript: z.string() });
const transcripts = z.object({ terminals: z.array(transcribed) });

await contract(
  "display-manager",
  "os.displaymanager",
  "D01 S05: Submit returns while the program runs, its terminal is BUSY, Finish reports once and Close cancels",
  async (open) => {
    const launched = { count: 0 };
    const manager = await open({
      ...imports,
      Launch: () => {
        launched.count += 1;

        return ok({ process: `p${String(launched.count)}` });
      },
      Cancel: () => ok(),
    });
    const text = () => transcripts.parse(manager.calls.at(-1)?.input).terminals.at(0)?.transcript;

    await manager.call("OpenDesktop");
    const shell = key(await manager.call("Open", { role, terminal: true }));

    await manager.call("Draft", { ...shell, input: "count  to ten" });
    assert.deepEqual(await manager.call("Submit", shell), ok());
    assert.deepEqual(manager.calls.at(-1), {
      operation: "Launch",
      input: { program: "count", arguments: ["to", "ten"] },
    });
    assert.deepEqual(await manager.call("Submit", shell), refused("BUSY"));
    assert.deepEqual(await manager.call("Draft", { ...shell, input: "next" }), ok());
    assert.equal(text(), "$ count  to ten\n");
    assert.deepEqual(await manager.call("Finish", { process: "p1", code: 3 }), ok());
    assert.equal(text(), "$ count  to ten\nexit 3\n");

    const before = manager.calls.length;

    assert.deepEqual(await manager.call("Finish", { process: "p1", code: 3 }), ok());
    assert.equal(manager.calls.length, before);
    await manager.call("Submit", shell);
    assert.deepEqual(await manager.call("Close", shell), ok());
    assert.deepEqual(
      manager.calls.filter(({ operation }) => operation === "Cancel").map(({ input }) => input),
      [{ process: "p2" }],
    );
  },
);

await contract(
  "display-manager",
  "os.displaymanager",
  "S11 V02: an action refused CONFLICT is applied again to the session that replaced it",
  async (open) => {
    const saves = { conflicts: 0 };
    const manager = await open({
      ...imports,
      Save: () => {
        saves.conflicts -= 1;

        return saves.conflicts === 0 ? refused("CONFLICT") : save();
      },
    });

    await manager.call("OpenDesktop");
    const first = key(await manager.call("Open", { role, terminal: true }));

    saves.conflicts = 1;
    const second = key(await manager.call("Open", { role, terminal: true }));

    assert.equal(second.key, first.key);
    assert.equal(shown.parse(manager.calls.at(-1)?.input).windows.length, 1);
    saves.conflicts = 0;
    await manager.call("Open", { role, terminal: true });
    saves.conflicts = 1;
    assert.deepEqual(await manager.call("Close", second), refused("MISSING"));
    assert.deepEqual(shown.parse(manager.calls.at(-1)?.input).windows, []);
  },
);
