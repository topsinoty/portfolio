import assert from "node:assert/strict";
import * as z from "zod/mini";
import { contract, ok, refused } from "./support/service.ts";
import { store } from "./support/store.ts";

const checkpointed = z.object({ ok: z.object({ revision: z.string() }) });
const encoder = new TextEncoder();

function data(text: string) {
  return encoder.encode(text).toBase64();
}

function revision(checkpoint: unknown) {
  return checkpointed.parse(checkpoint).ok;
}

function setup() {
  const { stored, Get, Put } = store();
  const caller = { process: "p1", roles: ["os.program#Program", "os.session#Session"] };

  return {
    stored,
    caller,
    imports: { Get, Put, Origin: () => ok({ module: "m1", ...caller, tick: 1 }) },
  };
}

await contract(
  "fs",
  "os.files",
  "S07: Chdir resolves dots and separators inside the root for the caller alone",
  async (open) => {
    const { caller, imports } = setup();
    const files = await open(imports);

    assert.deepEqual(await files.call("Chdir", { path: "/home" }), ok({ cwd: "/home" }));
    assert.deepEqual(
      await files.call("Write", { path: "./a//b/../c", data: "" }),
      refused("MISSING"),
    );
    assert.deepEqual(await files.call("Write", { path: ".//b/../c", data: data("x") }), ok());
    assert.deepEqual(await files.call("Read", { path: "/home/c" }), ok({ data: data("x") }));
    assert.deepEqual(await files.call("Chdir", { path: "../.." }), refused("DENIED"));
    assert.deepEqual(await files.call("Chdir", { path: "c" }), refused("INVALID"));
    assert.deepEqual(await files.call("Read", { path: "c" }), ok({ data: data("x") }));
    caller.process = "p2";
    assert.deepEqual(await files.call("Read", { path: "c" }), refused("MISSING"));
    assert.deepEqual(await files.call("Chdir", { path: "." }), ok({ cwd: "/" }));
  },
);

await contract(
  "fs",
  "os.files",
  "S06: Write needs an existing directory, Stat counts bytes and List is in byte order",
  async (open) => {
    const files = await open(setup().imports);
    const write = async (path: string, text = "x") =>
      files.call("Write", { path, data: data(text) });

    assert.deepEqual(await write("/missing/a"), refused("MISSING"));
    assert.deepEqual(await write("/home"), refused("CONFLICT"));

    for (const name of ["b", "é", "B", "a"]) {
      assert.deepEqual(await write(`/home/${name}`, name), ok());
    }

    assert.deepEqual(await write("/home/a/b"), refused("INVALID"));
    assert.deepEqual(
      await files.call("List", { path: "/home" }),
      ok({ entries: ["B", "a", "b", "é"].map((name) => ({ name, directory: false })) }),
    );
    assert.deepEqual(await files.call("Stat", { path: "/home" }), ok({ directory: true, size: 0 }));
    assert.deepEqual(
      await files.call("Stat", { path: "/home/é" }),
      ok({ directory: false, size: 2 }),
    );
    assert.deepEqual(await files.call("Read", { path: "/home/b" }), ok({ data: data("b") }));
  },
);

await contract(
  "fs",
  "os.files",
  "S08 S06: files outlive their process, and Restore returns to the checkpoint",
  async (open) => {
    const { imports } = setup();
    const first = await open(imports);
    const bytes = new Uint8Array([0, 255]).toBase64();
    const note = { path: "/home/note" };

    await first.call("Write", { ...note, data: bytes });
    const checkpoint = await first.call("Checkpoint");

    assert.deepEqual(await first.call("Checkpoint"), checkpoint);

    const second = await open(imports);

    assert.deepEqual(await second.call("Read", note), ok({ data: bytes }));
    assert.deepEqual(await second.call("Checkpoint"), checkpoint);
    await second.call("Write", { ...note, data: data("later") });
    assert.deepEqual(await second.call("Restore", revision(checkpoint)), ok());
    assert.deepEqual(await second.call("Read", note), ok({ data: bytes }));
  },
);

await contract(
  "fs",
  "os.files",
  "S08 V02: a missing or damaged revision is refused and the live files stay",
  async (open) => {
    const { stored, imports } = setup();
    const files = await open(imports);
    const note = { path: "/home/note" };

    await files.call("Write", { ...note, data: data("one") });
    const before = new Set(stored.keys());
    const first = revision(await files.call("Checkpoint"));

    await files.call("Write", { ...note, data: data("two") });
    const second = revision(await files.call("Checkpoint"));
    const [one = "", two = ""] = stored
      .keys()
      .filter((key) => !before.has(key))
      .toArray();

    stored.set(one, stored.get(two) ?? "");
    stored.set(two, "");
    assert.deepEqual(await files.call("Restore", first), refused("INVALID"));
    assert.deepEqual(await files.call("Restore", second), refused("INVALID"));
    assert.deepEqual(await files.call("Restore", { revision: "none" }), refused("MISSING"));
    assert.deepEqual(await files.call("Read", note), ok({ data: data("two") }));

    for (const tree of [
      "",
      "{}",
      '{"/":"AA=="}',
      '{"/home/x":"AA=="}',
      '{"/":null,"//b":null}',
      '{"/":null,"/../b":null}',
      '{"/":null,"/a":"AA==","/a/b":null}',
    ]) {
      for (const key of before) {
        stored.set(key, data(tree));
      }

      const damaged = new Map(stored);
      const restarted = await open(imports);

      assert.deepEqual(await restarted.call("Read", note), refused("INVALID"));
      assert.deepEqual(stored, damaged);
    }
  },
);

await contract(
  "fs",
  "os.files",
  "S06 V02: a refused store keeps the old contents",
  async (open) => {
    const { imports } = setup();
    const put = { serve: imports.Put };
    const files = await open({ ...imports, Put: (value) => put.serve(value) });
    const note = { path: "/home/note" };

    await files.call("Write", { ...note, data: data("old") });
    put.serve = () => refused("EXHAUSTED");
    assert.deepEqual(
      await files.call("Write", { ...note, data: data("new") }),
      refused("EXHAUSTED"),
    );
    assert.deepEqual(await files.call("Read", note), ok({ data: data("old") }));
  },
);

await contract(
  "fs",
  "os.files",
  "S06 F08: a Write whose end is unknown is followed by what the store holds",
  async (open) => {
    const { imports } = setup();
    const unknown = { err: { interrupted: { outcome: "UNKNOWN" } } };
    const { Put: keep } = imports;
    const put = { serve: keep };
    const files = await open({ ...imports, Put: (value) => put.serve(value) });
    const note = { path: "/home/note" };

    await files.call("Write", { ...note, data: data("old") });
    put.serve = () => unknown;
    assert.deepEqual(await files.call("Write", { ...note, data: data("lost") }), unknown);
    assert.deepEqual(await files.call("Read", note), ok({ data: data("old") }));

    put.serve = (value) => {
      keep(value);

      return unknown;
    };

    assert.deepEqual(await files.call("Write", { ...note, data: data("new") }), unknown);
    assert.deepEqual(await files.call("Read", note), ok({ data: data("new") }));
  },
);

await contract(
  "fs",
  "os.files",
  "S04: each request is decided for the caller's own roles, and a name in the request changes nothing",
  async (open) => {
    const { stored, caller, imports } = setup();
    const files = await open(imports);
    const note = { path: "/home/note" };

    await files.call("Write", { ...note, data: data("one") });
    const checkpoint = revision(await files.call("Checkpoint"));
    const before = new Map(stored);

    caller.roles = ["os.packages#Packages"];
    assert.deepEqual(await files.call("Read", note), ok({ data: data("one") }));
    const changed = { ...note, data: data("two") };
    const forged = { ...changed, subject: "p2", roles: ["os.program#Program"] };

    for (const [operation, value] of [
      ["Write", changed],
      ["Write", forged],
      ["Chdir", { path: "/home" }],
      ["Checkpoint", {}],
      ["Restore", checkpoint],
    ] satisfies Array<[string, Record<string, unknown>]>) {
      assert.deepEqual(await files.call(operation, value), refused("DENIED"));
    }

    caller.roles = [];
    assert.deepEqual(await files.call("Read", note), refused("DENIED"));
    assert.deepEqual(stored, before);
  },
);
