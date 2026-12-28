import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { parse } from "@bytecodealliance/jco-transpile/wasm-tools";
import * as z from "zod/mini";
import { startKernel } from "~/boot/platform/kernel";
import { pack } from "../../scripts/wasm.ts";
import { nodeHost } from "./support/host.ts";

const catalog = z.array(z.object({ service: z.string(), version: z.string(), pin: z.string() }));
const services = ["journal", "display", "files", "session", "displaymanager"];
const base = ["system", "display", "files", "session", "display-manager"];
const entries = catalog.parse(
  JSON.parse(await readFile("os/share/contracts/catalog.json", "utf8")),
);
const program = entries.find((entry) => entry.service === "os.program#Program");
const window = z.object({ key: z.string() });
const terminal = z.object({ windowKey: z.string(), transcript: z.string() });
const frame = z.object({ windows: z.array(window), terminals: z.array(terminal) });
const envelope = z.object({
  kind: z.literal("transfer"),
  body: z.object({ entry: z.literal("os.journal#Record"), payload: z.instanceof(Uint8Array) }),
});

async function crashing() {
  const image = await parse(`(component
    (core module $m
      (memory (export "memory") 1)
      (func (export "realloc") (param i32 i32 i32 i32) (result i32) (i32.const 1024))
      (func (export "run") (param i32 i32) (result i32) unreachable))
    (core instance $i (instantiate $m))
    (type $run (func (param "arguments" (list string)) (result s32)))
    (func $run (type $run)
      (canon lift (core func $i "run") (memory (core memory $i "memory")) (realloc (core func $i "realloc"))))
    (instance $program (export "run" (func $run)))
    (export "os:program/program@0.4.0" (instance $program)))`);
  const folder = await mkdtemp(path.join(tmpdir(), "crash-"));
  const manifest = `name = 'crash'\nversion = '0.1.0'\nimports = []\nexports = ['os.program#Program@0.4.0']\nneeds = []\n\n[limits]\nmemory-bytes = 1048576\nthreads = 2\noutstanding-calls = 2\n`;

  await writeFile(path.join(folder, "image.wasm"), image);
  await writeFile(path.join(folder, "manifest.toml"), manifest);
  await pack(
    path.join(folder, "image.wasm"),
    path.join(folder, "manifest.toml"),
    path.join(folder, "artifact.wasm"),
  );

  return {
    artifact: new Uint8Array(await readFile(path.join(folder, "artifact.wasm"))),
    id: await readFile(path.join(folder, "artifact.id"), "utf8"),
  };
}

async function identity(name: string) {
  return readFile(`modules/${name}/build/artifact.id`, "utf8");
}

async function boot(
  stored: Map<string, string>,
  extra: Array<string>,
  choice?: string,
  seed?: Uint8Array,
) {
  const roles = entries.filter((entry) =>
    services.some((service) => entry.service.startsWith(`os.${service}#`)),
  );
  const seeds = await Promise.all(
    [...base, ...extra].map(
      async (name) => new Uint8Array(await readFile(`modules/${name}/build/artifact.wasm`)),
    ),
  );
  const host = await nodeHost(stored);
  const image: unknown = await import(
    new URL("../../modules/boot/build/index.js", import.meta.url).href
  );
  const kernel = await startKernel(host, image);
  const choices = choice && program ? [{ role: program, artifact: choice }] : [];
  const epoch = await kernel.start({
    profile: "browser-component",
    policy: "desktop",
    roles,
    choices,
    seeds: seed ? [...seeds, seed] : seeds,
  });

  return { host, kernel, epoch };
}

async function command(machine: Awaited<ReturnType<typeof boot>>, input: string) {
  const { key } = z
    .object({ key: z.string() })
    .parse(await machine.kernel.deliver("Open", { role: program, terminal: true }));

  await machine.kernel.deliver("Draft", { key, input });
  await machine.kernel.deliver("Submit", { key });
  const last = machine.host.frames.at(-1) ?? "";
  const shown = frame.parse(JSON.parse(last.slice("Show ".length)));

  return {
    key,
    shown,
    transcript: shown.terminals.find((found) => found.windowKey === key)?.transcript,
  };
}

function records(posted: Array<unknown>) {
  return posted
    .map((message) => envelope.safeParse(message))
    .filter((found) => found.success)
    .map((found) => new TextDecoder().decode(found.data.body.payload))
    .filter((payload) => payload.includes('"category":"program"')).length;
}

function tree(artifact: Uint8Array) {
  const file = Buffer.from(artifact).toString("base64");

  return Buffer.from(`{"/":null,"/home":null,"/home/journal.wasm":"${file}"}`).toString("base64");
}

await test("D05 S05: installation is an ordinary program a terminal runs, and Packages retains what it installs", async () => {
  const artifact = new Uint8Array(await readFile("modules/system/build/artifact.wasm"));
  const stored = new Map([["files/tree", tree(artifact)]]);
  const machine = await boot(stored, ["packages", "programs"], await identity("programs"));

  try {
    const installed = await command(machine, "install /home/journal.wasm");

    assert.equal(installed.transcript, "$ install /home/journal.wasm\nexit 0\n");
    assert.ok(stored.has("packages/installed"));
    const misused = await command(machine, "install one two");

    assert.equal(misused.transcript, "$ install one two\nexit 2\n");
    const unknown = await command(machine, "one");

    assert.equal(unknown.transcript, "$ one\nexit 2\n");
  } finally {
    await machine.kernel.shutdown(machine.epoch);
  }
});

await test("D05: with no Program provider a command is refused, and nothing installs it by another path", async () => {
  const stored = new Map<string, string>();
  const machine = await boot(stored, ["packages"]);

  try {
    const { transcript } = await command(machine, "install /home/journal.wasm");

    assert.equal(transcript, "$ install /home/journal.wasm\nrefused DENIED\n");
    assert.equal(stored.has("packages/installed"), false);
  } finally {
    await machine.kernel.shutdown(machine.epoch);
  }
});

await test("D05: reset is an ordinary program, and the desktop shows the empty session it commits", async () => {
  const machine = await boot(new Map(), ["packages", "programs"], await identity("programs"));

  try {
    const { shown } = await command(machine, "reset");

    assert.deepEqual(shown.windows, []);
    assert.deepEqual(shown.terminals, []);
  } finally {
    await machine.kernel.shutdown(machine.epoch);
  }
});

await test("D05: a crashed program is stopped, cleaned up and reported to the journal once", async () => {
  const crash = await crashing();
  const machine = await boot(new Map(), [], crash.id, crash.artifact);

  try {
    const { transcript } = await command(machine, "go");

    assert.equal(transcript, "$ go\ninterrupted UNKNOWN\n");
    await machine.kernel.run(50n);
    await machine.kernel.run(50n);
    assert.equal(records(machine.host.posted), 1);
  } finally {
    await machine.kernel.shutdown(machine.epoch);
  }
});
