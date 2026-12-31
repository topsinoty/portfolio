import assert from "node:assert/strict";
import { test } from "node:test";
import * as z from "zod/mini";
import { ShowInput } from "@contracts/presentation";
import { boot, open, settle } from "./support/programs.ts";

const record = z.looseObject({ windows: z.array(z.unknown()) });

async function opened(stored: Map<string, string>) {
  const machine = await boot(stored);

  await machine.halt();

  return machine.host.frames;
}

await test("D02 D03 S11: a reload restores the committed desktop before its first frame", async () => {
  const stored = new Map<string, string>();
  const [first] = await opened(stored);
  const committed = stored.get("session/committed");

  assert.ok(first?.startsWith("Show "));
  assert.ok(committed);
  assert.equal(stored.has("files/tree"), false);

  const [second] = await opened(stored);

  assert.equal(second, first);
  assert.equal(stored.get("session/committed"), committed);
  assert.ok(stored.has("files/tree"));
});

await test("D03: every user action is committed, and a reload shows the last frame first", async () => {
  const stored = new Map<string, string>();
  const machine = await boot(stored);
  const key = await open(machine);
  const other = { key: await open(machine) };

  await machine.deliver("Input", { key, text: "echo hi", entered: false });
  await machine.deliver("Place", { key, x: -12, y: 40, width: 500, height: 300 });
  await machine.deliver("Focus", { key });
  await machine.deliver("Minimize", { key: other.key, minimized: true });
  await machine.deliver("Close", { key: "none" });
  await machine.deliver("Open", { application: "none" });
  await machine.deliver("Focus", { key: other.key });
  await machine.deliver("Focus", { key });
  await settle(machine);
  await machine.halt();
  const last = machine.host.frames.at(-1);
  const [first] = await opened(stored);
  const app = { application: "terminal" };
  const empty = { title: "Terminal", text: "" };
  const label = "Command line";

  assert.ok(last);
  assert.equal(first, last);
  const drawn = ShowInput.parse(JSON.parse(last.slice("Show ".length)));

  assert.deepEqual(drawn, {
    focused: key,
    views: [
      {
        window: { key: other.key, ...app, x: 32, y: 32, width: 640, height: 400, minimized: false },
        surface: { ...empty, field: { label, text: "" } },
      },
      {
        window: { key, ...app, x: -12, y: 40, width: 500, height: 300, minimized: false },
        surface: { ...empty, field: { label, text: "echo hi" } },
      },
    ],
  });
});

await test("D04 S11: a damaged session record is refused and left as it was", async () => {
  const stored = new Map<string, string>();

  await opened(stored);
  const text = Buffer.from(stored.get("session/committed") ?? "", "base64").toString("utf8");
  const saved = record.parse(JSON.parse(text));
  const window = {
    key: "a",
    application: "terminal",
    x: 4,
    y: 8,
    width: 640,
    height: 480,
    minimized: false,
  };
  const damaged = Buffer.from(JSON.stringify({ ...saved, windows: [window] })).toString("base64");

  stored.set("session/committed", damaged);
  const before = new Map(stored);
  const machine = await boot(stored);

  await machine.halt();
  assert.deepEqual(machine.host.frames, []);
  assert.deepEqual(stored, before);
});
