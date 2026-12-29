import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import * as z from "zod/mini";
import {
  boot,
  program,
  records,
  reset,
  run,
  settle,
  submit,
  transcript,
} from "./support/programs.ts";

const quiet = await program("quiet", "(i32.const 2048)");
const damaged = await program("damaged", "(i32.const 2056)");
const gate = Promise.withResolvers<undefined>();
const server = createServer((request, response) => {
  void (async () => {
    if (request.url === "/slow") {
      response.write(quiet.artifact.subarray(0, 100));
      await gate.promise;
      response.end(quiet.artifact.subarray(100));
    } else {
      response.end(request.url === "/quiet" ? quiet.artifact : damaged.artifact);
    }
  })();
});

server.listen(0, "127.0.0.1");
await once(server, "listening");
server.unref();

const { port } = z.object({ port: z.number() }).parse(server.address());
const address = `http://127.0.0.1:${String(port)}`;

async function ended(machine: Parameters<typeof transcript>[0], key: string) {
  while (!transcript(machine, key).includes("exit ")) {
    await settle(machine);
  }
}

await test("S14: an installed program runs only once allowed, is ready again after a reload, and a damaged one is reported once and stops nothing", async () => {
  const stored = new Map<string, string>();
  const first = await boot(stored, ["pkgm", "reset"], reset);

  for (const name of ["quiet", "damaged"]) {
    await ended(first, await submit(first, `pkgm install ${address}/${name}`));
  }

  const refused = await run(first, "quiet");

  assert.equal(refused.transcript, "$ quiet\nrefused MISSING\n");

  for (const name of ["quiet", "damaged"]) {
    const allowed = await run(first, `pkgm allow ${name}`);

    assert.ok(allowed.transcript.endsWith("exit 0\n"));
  }

  await first.kernel.shutdown(first.epoch);
  const kept = stored.keys().find((key) => key.startsWith("package/damaged/")) ?? "";

  stored.set(kept, Buffer.from("damaged").toString("base64"));
  const second = await boot(stored, ["pkgm", "reset"], reset);

  try {
    const { transcript: shown } = await run(second, "quiet");

    assert.equal(shown, "$ quiet\nexit 0\n");
    assert.equal(records(second.host.posted, "damaged was not made ready: INVALID"), 1);
  } finally {
    await second.kernel.shutdown(second.epoch);
  }
});

await test("S15: an address that is slow to answer holds up only the program that reads it", async () => {
  const machine = await boot(new Map(), ["pkgm", "reset"], reset);

  try {
    const waiting = await submit(machine, `pkgm install ${address}/slow`);

    await machine.kernel.run(50n);
    const started = performance.now();
    const other = await submit(machine, "one");

    while (!transcript(machine, other).includes("refused MISSING")) {
      await machine.kernel.run(50n);
    }

    assert.ok(performance.now() - started < 3000);
    assert.equal(transcript(machine, waiting), `$ pkgm install ${address}/slow\n`);
    gate.resolve(undefined);
    await ended(machine, waiting);
    assert.ok(transcript(machine, waiting).endsWith("exit 0\n"));
  } finally {
    await machine.kernel.shutdown(machine.epoch);
  }
});
