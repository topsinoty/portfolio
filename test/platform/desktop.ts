import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import * as z from "zod/mini";
import { startKernel } from "~/boot/platform/kernel";
import { nodeHost } from "./support/host.ts";

const catalog = z.array(z.object({ service: z.string(), version: z.string(), pin: z.string() }));
const record = z.looseObject({ windows: z.array(z.unknown()) });
const services = ["display", "files", "session", "displaymanager"];
const modules = ["display", "files", "session", "display-manager"];

async function boot(stored: Map<string, string>) {
  const entries = catalog.parse(
    JSON.parse(await readFile("os/share/contracts/catalog.json", "utf8")),
  );
  const roles = entries.filter((entry) =>
    services.some((service) => entry.service.startsWith(`os.${service}#`)),
  );
  const seeds = await Promise.all(
    modules.map(async (name) => readFile(`modules/${name}/build/artifact.wasm`)),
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

await test("a reload restores the committed desktop before its first frame", async () => {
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

await test("a damaged session record is refused and left as it was", async () => {
  const stored = new Map<string, string>();

  await open(stored);
  const text = Buffer.from(stored.get("session/committed") ?? "", "base64").toString("utf8");
  const saved = record.parse(JSON.parse(text));
  const role = { service: "demo#Shell", version: "1", pin: "sha256:0" };
  const window = { key: "a", role, x: 4, y: 8, width: 640, height: 480, minimized: false };
  const damaged = Buffer.from(JSON.stringify({ ...saved, windows: [window] })).toString("base64");

  stored.set("session/committed", damaged);
  const before = new Map(stored);
  const machine = await boot(stored);

  await assert.rejects(machine.start());
  assert.deepEqual(machine.frames, []);
  assert.deepEqual(stored, before);
  await Promise.all(machine.workers.map(async (worker) => worker.terminate()));
});
