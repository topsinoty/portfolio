import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import * as z from "zod/mini";
import { manifest } from "./support/manifest.ts";
import {
  boot,
  program,
  records,
  run,
  settle,
  shown,
  submit,
  transcript,
} from "./support/programs.ts";

const journal = z
  .looseObject({ version: z.string() })
  .parse(manifest(await readFile("os/srv/modules/os/modules/journal.wasm")));
const installedAtBoot = z
  .object({ arguments: z.array(z.string()) })
  .parse(JSON.parse(await readFile("os/srv/modules/os/plan.json", "utf8")))
  .arguments.filter((argument) => argument.startsWith("pkgm install")).length;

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

await test("D05 S05: installation is an ordinary program a terminal runs, and pkgm keeps what it installs", async () => {
  const artifact = new Uint8Array(await readFile("os/srv/modules/os/modules/journal.wasm"));
  const stored = new Map([["files/tree", tree(artifact)]]);
  const machine = await boot(stored);

  try {
    const installed = await run(machine, "pkgm install /home/journal.wasm");

    assert.equal(
      installed.transcript,
      `$ pkgm install /home/journal.wasm\njournal ${journal.version} is installed. It asks for:\n  os.process#Process Origin\nTo approve that and use it: pkgm allow journal\nexit 0\n`,
    );
    assert.equal(packages(stored).length, installedAtBoot + 1);
    const misused = await run(machine, "pkgm install one two");

    assert.ok(misused.transcript.includes("pkgm allow <name>"));
    assert.ok(misused.transcript.endsWith("exit 2\n"));
    const unknown = await run(machine, "one");

    assert.equal(unknown.transcript, "$ one\nrefused MISSING\n");
  } finally {
    await machine.halt();
  }
});

await test("S02: two installations at the same moment both remain", async () => {
  const files = await Promise.all(
    ["journal", "libauthpol"].map(async (name) => {
      const file = await readFile(`os/srv/modules/os/modules/${name}.wasm`);

      return `"/home/${name}.wasm":"${file.toString("base64")}"`;
    }),
  );
  const home = Buffer.from(`{"/":null,"/home":null,${files.join(",")}}`).toString("base64");
  const stored = new Map([["files/tree", home]]);
  const machine = await boot(stored);

  try {
    const keys = [
      await submit(machine, "pkgm install /home/journal.wasm"),
      await submit(machine, "pkgm install /home/libauthpol.wasm"),
    ];

    while (keys.some((key) => !transcript(machine, key).includes("exit "))) {
      await settle(machine);
    }

    assert.equal(packages(stored).length, installedAtBoot + 2);
  } finally {
    await machine.halt();
  }
});

await test("D05: Reset closes every window, and the desktop shows the empty session it commits", async () => {
  const machine = await boot(new Map());

  try {
    await run(machine, "pkgm list");
    await machine.deliver("Reset", {});
    await settle(machine);

    assert.deepEqual(shown(machine), []);
  } finally {
    await machine.halt();
  }
});

await test("D05: a crashed program is stopped, cleaned up and reported to the journal once", async () => {
  const crash = await program("crash", "unreachable");
  const machine = await boot(new Map(), [crash.artifact]);

  try {
    const crashed = await run(machine, "crash");

    assert.equal(crashed.transcript, "$ crash\nfaulted\n");
    await settle(machine);
    assert.equal(records(machine.host.posted), 1);
  } finally {
    await machine.halt();
  }
});
