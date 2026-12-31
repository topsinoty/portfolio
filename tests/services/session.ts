import assert from "node:assert/strict";
import * as z from "zod/mini";
import { surface, window } from "./support/desktop.ts";
import { contract, ok, refused } from "./support/service.ts";
import { store } from "./support/store.ts";

const record = z.looseObject({ revision: z.string() });
const restored = z.object({ ok: z.object({ snapshot: record }) });

const written = z.object({ windows: z.array(z.unknown()) });
const revised = z.object({ revision: z.string().check(z.minLength(1)) });
const saved = z.object({ ok: revised });
const shown = z.object({ views: z.array(z.object({ window: z.object({ key: z.string() }) })) });
const manager = { process: "p1", roles: ["os.displaymanager#DisplayManager"] };
const app = { process: "p2", roles: ["os.program#Program"] };
const live = { ...window("a"), process: app.process };

function snapshot(focused = "a") {
  return { revision: "", windows: [{ ...window("a"), minimized: true }], focused };
}

function setup() {
  const { stored, Get, Put } = store();
  const caller = { ...manager };
  const imports = {
    Origin: () => ok({ module: "m1", ...caller, tick: 1 }),
    Get,
    Put,
    Checkpoint: () => ok({ revision: "files-1" }),
    Restore: () => ok(),
    Show: () => ok(),
    Wake: () => ok(),
  };

  return { stored, caller, imports };
}

await contract(
  "display-server",
  "os.session",
  "S11 D03: a commit keeps every field but the process, and binds the file checkpoint",
  async (open) => {
    const { stored, imports } = setup();
    const session = await open(imports);

    assert.deepEqual(await session.call("Restore"), ok());
    const [minimized] = snapshot().windows;
    const windows = [{ ...minimized, process: "p2" }];
    const input = { snapshot: { ...snapshot(), windows } };
    const committed = saved.parse(await session.call("Save", input)).ok;

    const text = Buffer.from(stored.get("session/committed") ?? "", "base64").toString("utf8");

    assert.deepEqual(written.parse(JSON.parse(text)).windows, [minimized]);
    const reloaded = await open(imports);
    const found = restored.parse(await reloaded.call("Restore")).ok.snapshot;

    assert.deepEqual(found, { ...snapshot(), ...committed });
    assert.deepEqual(reloaded.calls, [
      { operation: "Get", input: { key: "session/committed" } },
      { operation: "Restore", input: { revision: "files-1" } },
    ]);
  },
);

await contract(
  "display-server",
  "os.session",
  "S11 V02: an incomplete snapshot or an interrupted commit keeps the previous one",
  async (open) => {
    const { stored, imports } = setup();
    const checkpoint = { serve: imports.Checkpoint };
    const put = { serve: imports.Put };
    const session = await open({
      ...imports,
      Checkpoint: () => checkpoint.serve(),
      Put: (value) => put.serve(value),
    });

    await session.call("Save", { snapshot: snapshot() });
    const committed = await session.call("Restore");
    const before = new Map(stored);

    assert.deepEqual(
      await session.call("Save", { snapshot: snapshot("missing") }),
      refused("INVALID"),
    );
    put.serve = () => refused("EXHAUSTED");
    assert.deepEqual(await session.call("Save", { snapshot: snapshot() }), refused("EXHAUSTED"));
    checkpoint.serve = () => refused("BUSY");
    assert.deepEqual(await session.call("Save", { snapshot: snapshot() }), refused("BUSY"));
    assert.deepEqual(stored, before);
    assert.deepEqual(await session.call("Restore"), committed);
  },
);

await contract(
  "display-server",
  "os.session",
  "S11 D04 V02: a record damaged at any byte is refused before any file is restored",
  async (open) => {
    const { stored, caller, imports } = setup();
    const session = await open(imports);

    await session.call("Save", { snapshot: { ...snapshot(), windows: [live] } });
    Object.assign(caller, app);
    assert.deepEqual(await session.call("Draw", { surface: surface("held") }, "os.display"), ok());
    Object.assign(caller, manager);
    const reloaded = await open(imports);
    const [[key, data] = ["", ""]] = stored;
    const bytes = Uint8Array.fromBase64(data);
    const half = bytes.slice(0, bytes.length / 2);
    const damaged = bytes
      .keys()
      .map((index) => bytes.map((byte, at) => (at === index ? byte ^ 1 : byte)))
      .toArray();

    for (const broken of [half, ...damaged]) {
      stored.set(key, broken.toBase64());
      assert.deepEqual(await reloaded.call("Restore"), refused("INVALID"));
      assert.equal(stored.get(key), broken.toBase64());
    }

    assert.ok(reloaded.calls.every(({ operation }) => operation !== "Restore"));
  },
);

await contract(
  "display-server",
  "os.session",
  "S11 V02: a Save from a revision another commit replaced is CONFLICT and changes nothing",
  async (open) => {
    const { stored, imports } = setup();
    const session = await open(imports);
    const first = saved.parse(await session.call("Save", { snapshot: snapshot() })).ok;
    const next = { ...snapshot(), ...first, windows: [window("a")] };
    const second = saved.parse(await session.call("Save", { snapshot: next })).ok;
    const before = new Map(stored);

    assert.notEqual(second.revision, first.revision);
    assert.deepEqual(await session.call("Save", { snapshot: next }), refused("CONFLICT"));
    assert.deepEqual(stored, before);
    saved.parse(await session.call("Save", { snapshot: snapshot() }));
  },
);

await contract(
  "display-server",
  "os.session",
  "S11 F08: a commit that cannot be shown is still a commit, and the next Save is made from it",
  async (open) => {
    const { caller, imports } = setup();
    const session = await open({ ...imports, Show: () => refused("CLOSED") });
    const first = { ...snapshot(), windows: [live] };
    const committed = saved.parse(await session.call("Save", { snapshot: first })).ok;

    Object.assign(caller, app);
    assert.deepEqual(await session.call("Draw", { surface: surface("held") }, "os.display"), ok());
    assert.deepEqual(
      await session.call("Recall", {}, "os.display"),
      ok({ surface: surface("held") }),
    );
    Object.assign(caller, manager);
    saved.parse(await session.call("Save", { snapshot: { ...first, ...committed } }));
  },
);

await contract(
  "display-server",
  "os.session",
  "S11 S13 F08: after a Save that ends UNKNOWN, the process of a window it removed draws in a new window",
  async (open) => {
    const { stored, caller, imports } = setup();
    const { Put: keep } = imports;
    const put = { answer: ok() };
    const session = await open({
      ...imports,
      Put: (value) => {
        keep(value);

        return put.answer;
      },
    });

    await session.call("Save", { snapshot: { ...snapshot(), windows: [live] } });
    session.calls.length = 0;
    put.answer = { err: { interrupted: { outcome: "UNKNOWN" } } };
    const closed = { revision: "", windows: [window("b")] };

    assert.deepEqual(await session.call("Save", { snapshot: closed }), put.answer);
    put.answer = ok();
    session.calls.length = 0;
    Object.assign(caller, app);
    assert.deepEqual(await session.call("Draw", { surface: surface("held") }, "os.display"), ok());
    assert.deepEqual(
      shown.parse(session.calls.at(-1)?.input).views.map((view) => view.window.key),
      ["b", "w1"],
    );
  },
);

await contract(
  "display-server",
  "os.session",
  "S11: a Draw keeps the revision that the next Save is made from",
  async (open) => {
    const { stored, caller, imports } = setup();
    const session = await open(imports);
    const first = { ...snapshot(), windows: [live] };
    const { revision } = saved.parse(await session.call("Save", { snapshot: first })).ok;
    const before = new Map(stored);

    Object.assign(caller, app);
    assert.deepEqual(await session.call("Draw", { surface: surface("held") }, "os.display"), ok());
    assert.notDeepEqual(stored, before);
    Object.assign(caller, manager);
    saved.parse(await session.call("Save", { snapshot: { ...first, revision } }));
    assert.deepEqual(session.calls.at(-1)?.input, {
      views: [{ window: window("a"), surface: surface("held") }],
      focused: "a",
    });
  },
);

await contract(
  "display-server",
  "os.session",
  "D03 S11: what a window holds survives a reload with its key, and goes with it",
  async (open) => {
    const { stored, caller, imports } = setup();
    const before = await open(imports);
    const first = { ...snapshot(), windows: [live] };

    await before.call("Save", { snapshot: first });
    Object.assign(caller, app);
    await before.call("Draw", { surface: surface("held") }, "os.display");
    Object.assign(caller, manager);
    assert.ok(
      stored
        .values()
        .every((data) => !new TextDecoder().decode(Uint8Array.fromBase64(data)).includes("p2")),
    );

    const session = await open(imports);
    const { revision } = restored.parse(await session.call("Restore")).ok.snapshot;
    const windows = [{ ...window("a"), process: "p7" }];
    const next = saved.parse(
      await session.call("Save", { snapshot: { revision, windows, focused: "a" } }),
    ).ok;

    Object.assign(caller, { ...app, process: "p7" });
    assert.deepEqual(
      await session.call("Recall", {}, "os.display"),
      ok({ surface: surface("held") }),
    );
    Object.assign(caller, manager);
    const closed = saved.parse(
      await session.call("Save", { snapshot: { ...next, windows: [window("b")] } }),
    ).ok;

    await session.call("Save", { snapshot: { ...closed, windows } });
    Object.assign(caller, { ...app, process: "p7" });
    assert.deepEqual(await session.call("Recall", {}, "os.display"), ok());
  },
);
