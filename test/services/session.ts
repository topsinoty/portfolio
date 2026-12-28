import assert from "node:assert/strict";
import * as z from "zod/mini";
import { terminal, window } from "./support/desktop.ts";
import { called, contract, ok, refused } from "./support/service.ts";
import { store } from "./support/store.ts";

const record = z.looseObject({ revision: z.string(), filesRevision: z.string() });
const restored = z.object({ ok: z.object({ snapshot: record }) });

const revised = z.object({ revision: z.string().check(z.minLength(1)) });
const saved = z.object({ ok: revised });

function snapshot(focused = "a") {
  return {
    revision: "",
    filesRevision: "stale",
    windows: [{ ...window("a"), minimized: true }],
    terminals: [terminal("a")],
    focused,
  };
}

function setup() {
  const { stored, Get, Put } = store();
  const imports = {
    ...called("os.displaymanager#DisplayManager"),
    Get,
    Put,
    Checkpoint: () => ok({ revision: "files-1" }),
    Restore: () => ok(),
  };

  return { stored, imports };
}

await contract(
  "display-server",
  "os.session",
  "S11 D03: a commit keeps every field and binds the file checkpoint",
  async (open) => {
    const session = await open(setup().imports);

    assert.deepEqual(await session.call("Restore"), ok());
    const committed = saved.parse(await session.call("Save", { snapshot: snapshot() })).ok;
    const found = restored.parse(await session.call("Restore")).ok.snapshot;

    assert.equal(found.filesRevision, "files-1");
    assert.equal(found.revision, committed.revision);
    assert.deepEqual({ ...found, revision: "", filesRevision: "stale" }, snapshot());
    assert.deepEqual(session.calls.at(-1), {
      operation: "Restore",
      input: { revision: "files-1" },
    });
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
    const { stored, imports } = setup();
    const session = await open(imports);

    await session.call("Save", { snapshot: snapshot() });
    const [[key, data] = ["", ""]] = stored;
    const bytes = Uint8Array.fromBase64(data);
    const half = bytes.slice(0, bytes.length / 2);
    const damaged = bytes
      .keys()
      .map((index) => bytes.map((byte, at) => (at === index ? byte ^ 1 : byte)))
      .toArray();

    for (const broken of [half, ...damaged]) {
      stored.set(key, broken.toBase64());
      assert.deepEqual(await session.call("Restore"), refused("INVALID"));
    }

    assert.ok(session.calls.every(({ operation }) => operation !== "Restore"));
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
