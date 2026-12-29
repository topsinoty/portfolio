import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { boot, program, records, reset, run, settle, submit } from "./support/programs.ts";

function tree(artifact: Uint8Array) {
  const file = Buffer.from(artifact).toString("base64");

  return Buffer.from(`{"/":null,"/home":null,"/home/journal.wasm":"${file}"}`).toString("base64");
}

function packages(stored: ReadonlyMap<string, string>) {
  return stored
    .keys()
    .filter((key) => key.startsWith("package/"))
    .toArray();
}

await test("D05 S05: installation is an ordinary program a terminal runs, and Packages retains what it installs", async () => {
  const artifact = new Uint8Array(await readFile("build/modules/journal/artifact.wasm"));
  const stored = new Map([["files/tree", tree(artifact)]]);
  const machine = await boot(stored, ["pkgm", "reset"], reset);

  try {
    const installed = await run(machine, "pkgm install /home/journal.wasm");

    assert.equal(
      installed.transcript,
      "$ pkgm install /home/journal.wasm\njournal 0.2.0 is installed. It asks for:\n  os.process#Process Origin\nTo approve that and use it: pkgm allow journal\nexit 0\n",
    );
    assert.equal(packages(stored).length, 1);
    const misused = await run(machine, "pkgm install one two");

    assert.ok(misused.transcript.includes("pkgm allow <name>"));
    assert.ok(misused.transcript.endsWith("exit 2\n"));
    const unknown = await run(machine, "one");

    assert.equal(unknown.transcript, "$ one\nrefused MISSING\n");
  } finally {
    await machine.kernel.shutdown(machine.epoch);
  }
});

await test("S02: two installations at the same moment both remain", async () => {
  const files = await Promise.all(
    ["journal", "reset"].map(async (name) => {
      const file = await readFile(`build/modules/${name}/artifact.wasm`);

      return `"/home/${name}.wasm":"${file.toString("base64")}"`;
    }),
  );
  const home = Buffer.from(`{"/":null,"/home":null,${files.join(",")}}`).toString("base64");
  const stored = new Map([["files/tree", home]]);
  const machine = await boot(stored, ["pkgm", "reset"], reset);

  try {
    await submit(machine, "pkgm install /home/journal.wasm");
    await submit(machine, "pkgm install /home/reset.wasm");
    await settle(machine);
    assert.equal(packages(stored).length, 2);
  } finally {
    await machine.kernel.shutdown(machine.epoch);
  }
});

await test("D05: with no Program provider a command is refused, and nothing installs it by another path", async () => {
  const stored = new Map<string, string>();
  const machine = await boot(stored, []);

  try {
    const { transcript } = await run(machine, "pkgm install /home/journal.wasm");

    assert.equal(transcript, "$ pkgm install /home/journal.wasm\nrefused MISSING\n");
    assert.deepEqual(packages(stored), []);
  } finally {
    await machine.kernel.shutdown(machine.epoch);
  }
});

await test("D05: reset is an ordinary program, and the desktop shows the empty session it commits", async () => {
  const machine = await boot(new Map(), ["pkgm", "reset"], reset);

  try {
    const { shown } = await run(machine, "reset");

    assert.deepEqual(shown, []);
  } finally {
    await machine.kernel.shutdown(machine.epoch);
  }
});

await test("D05: a crashed program is stopped, cleaned up and reported to the journal once", async () => {
  const crash = await program("crash", "unreachable");
  const machine = await boot(new Map(), [], crash.id, crash.artifact);

  try {
    const { transcript } = await run(machine, "crash");

    assert.equal(transcript, "$ crash\ninterrupted UNKNOWN\n");
    await settle(machine);
    assert.equal(records(machine.host.posted), 1);
  } finally {
    await machine.kernel.shutdown(machine.epoch);
  }
});
