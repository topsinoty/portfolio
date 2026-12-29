import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import * as z from "zod/mini";
import { startKernel } from "~/boot/platform/kernel";
import { ShowInput } from "@contracts/presentation";
import { nodeHost } from "./support/host.ts";
import { settle } from "./support/programs.ts";

const catalog = z.array(z.object({ service: z.string(), version: z.string(), pin: z.string() }));
const opened = z.object({ key: z.string() });
const record = z.looseObject({ windows: z.array(z.unknown()) });
const services = ["journal", "display", "files", "session", "displaymanager"];
const modules = ["journal", "display-server", "fs", "display-manager", "terminal"];

async function boot(stored: Map<string, string>) {
  const entries = catalog.parse(
    JSON.parse(await readFile("os/share/contracts/catalog.json", "utf8")),
  );
  const roles = entries.filter((entry) =>
    services.some((service) => entry.service.startsWith(`os.${service}#`)),
  );
  const seeds = await Promise.all(
    modules.map(async (name) => readFile(`build/modules/${name}/artifact.wasm`)),
  );
  const host = await nodeHost(stored);
  const image: unknown = await import(
    new URL("../../modules/boot/build/index.js", import.meta.url).href
  );
  const kernel = await startKernel(host, image);
  const plan = {
    profile: "browser-component",
    policy: "desktop",
    roles,
    choices: [],
    seeds: seeds.map((seed) => new Uint8Array(seed)),
  };

  assert.equal(roles.length, services.length);

  return {
    frames: host.frames,
    workers: host.workers,
    start: async () => kernel.start(plan),
    kernel,
  };
}

async function open(stored: Map<string, string>) {
  const machine = await boot(stored);

  await machine.kernel.shutdown(await machine.start());

  return machine.frames;
}

await test("D02 D03 S11: a reload restores the committed desktop before its first frame", async () => {
  const stored = new Map<string, string>();
  const [first] = await open(stored);
  const committed = stored.get("session/committed");

  assert.ok(first?.startsWith("Show "));
  assert.ok(committed);
  assert.equal(stored.has("files/tree"), false);

  const [second] = await open(stored);

  assert.equal(second, first);
  assert.equal(stored.get("session/committed"), committed);
  assert.ok(stored.has("files/tree"));
});

await test("B08 D03: every user action is committed, and a reload shows the last frame first", async () => {
  const stored = new Map<string, string>();
  const machine = await boot(stored);
  const epoch = await machine.start();
  const { key } = opened.parse(await machine.kernel.deliver("Open", { application: "terminal" }));
  const other = opened.parse(await machine.kernel.deliver("Open", { application: "terminal" }));

  await machine.kernel.deliver("Input", { key, text: "echo hi", entered: false });
  await machine.kernel.deliver("Place", { key, x: -12, y: 40, width: 500, height: 300 });
  await machine.kernel.deliver("Focus", { key });
  await machine.kernel.deliver("Minimize", { key: other.key, minimized: true });
  await assert.rejects(machine.kernel.deliver("Close", { key: "none" }));
  await assert.rejects(machine.kernel.deliver("Shutdown", {}));
  await assert.rejects(machine.kernel.deliver("Place", { key, x: 0, y: 0, height: 10 }));
  await assert.rejects(machine.kernel.deliver("Focus", { key: 7 }));
  await assert.rejects(machine.kernel.deliver("Open", { application: "none" }));
  await machine.kernel.deliver("Focus", { key: other.key });
  await machine.kernel.deliver("Focus", { key });
  await settle(machine);
  await machine.kernel.shutdown(epoch);
  const last = machine.frames.at(-1);
  const [first] = await open(stored);
  const app = { application: "terminal" };
  const empty = { title: "Terminal", text: "" };
  const label = "Command line in /home";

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

  await open(stored);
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

  await assert.rejects(machine.start());
  assert.deepEqual(machine.frames, []);
  assert.deepEqual(stored, before);
  await Promise.all(machine.workers.map(async (worker) => worker.terminate()));
});
