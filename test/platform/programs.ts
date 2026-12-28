import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { boot, command, program, records, reset, settle } from "./support/programs.ts";

function tree(artifact: Uint8Array) {
  const file = Buffer.from(artifact).toString("base64");

  return Buffer.from(`{"/":null,"/home":null,"/home/journal.wasm":"${file}"}`).toString("base64");
}

await test("D05 S05: installation is an ordinary program a terminal runs, and Packages retains what it installs", async () => {
  const artifact = new Uint8Array(await readFile("modules/journal/build/artifact.wasm"));
  const stored = new Map([["files/tree", tree(artifact)]]);
  const machine = await boot(stored, ["pkgm", "reset"], reset);

  try {
    const installed = await command(machine, "pkgm install /home/journal.wasm");

    assert.equal(installed.transcript, "$ pkgm install /home/journal.wasm\nexit 0\n");
    assert.ok(stored.has("packages/installed"));
    const misused = await command(machine, "pkgm install one two");

    assert.equal(misused.transcript, "$ pkgm install one two\nexit 2\n");
    const unknown = await command(machine, "one");

    assert.equal(unknown.transcript, "$ one\nrefused MISSING\n");
  } finally {
    await machine.kernel.shutdown(machine.epoch);
  }
});

await test("D05: with no Program provider a command is refused, and nothing installs it by another path", async () => {
  const stored = new Map<string, string>();
  const machine = await boot(stored, []);

  try {
    const { transcript } = await command(machine, "pkgm install /home/journal.wasm");

    assert.equal(transcript, "$ pkgm install /home/journal.wasm\nrefused MISSING\n");
    assert.equal(stored.has("packages/installed"), false);
  } finally {
    await machine.kernel.shutdown(machine.epoch);
  }
});

await test("D05: reset is an ordinary program, and the desktop shows the empty session it commits", async () => {
  const machine = await boot(new Map(), ["pkgm", "reset"], reset);

  try {
    const { shown } = await command(machine, "reset");

    assert.deepEqual(shown.windows, []);
    assert.deepEqual(shown.terminals, []);
  } finally {
    await machine.kernel.shutdown(machine.epoch);
  }
});

await test("D05: a crashed program is stopped, cleaned up and reported to the journal once", async () => {
  const crash = await program("crash", "unreachable");
  const machine = await boot(new Map(), [], crash.id, crash.artifact);

  try {
    const { transcript } = await command(machine, "crash");

    assert.equal(transcript, "$ crash\ninterrupted UNKNOWN\n");
    await settle(machine);
    assert.equal(records(machine.host.posted), 1);
  } finally {
    await machine.kernel.shutdown(machine.epoch);
  }
});
