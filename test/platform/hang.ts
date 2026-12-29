import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import * as z from "zod/mini";
import { createPlatform } from "~/boot/platform/platform";
import { bounds, nodeHost } from "./support/host.ts";
import {
  boot,
  program,
  records,
  reset,
  settle,
  shown,
  submit,
  transcript,
} from "./support/programs.ts";

const responsive = 1000;
const session = z.object({ windows: z.array(z.unknown()) });

await test("D01 D05: a hung program leaves the desktop responsive, and closing its window stops, cleans up and reports it once", async () => {
  const hang = await program("hang", "(loop $again (br $again)) (i32.const 0)");
  const machine = await boot(new Map(), ["pkgm", "reset"], reset, hang.artifact);

  try {
    const { kernel, host } = machine;
    const idle = host.workers.length;
    const key = await submit(machine, "hang");

    while (host.workers.length < idle + 2) {
      await kernel.run(50n);
    }

    const [terminal, worker] = host.workers.slice(idle);

    assert.ok(terminal);
    assert.ok(worker);
    assert.equal(transcript(machine, key), "$ hang\n");

    const pumping = { live: true };
    const pumped = (async () => {
      while (pumping.live) {
        await kernel.run(50n);
      }
    })();
    const started = performance.now();
    const other = await submit(machine, "reset now");
    const elapsed = performance.now() - started;

    assert.ok(elapsed < 3 * responsive, `three actions took ${String(elapsed)} ms`);

    while (!transcript(machine, other).includes("exit")) {
      assert.ok(performance.now() - started < 5 * responsive);
      await kernel.run(50n);
    }

    assert.equal(transcript(machine, other), "$ reset now\nreset takes no arguments\nexit 2\n");
    assert.equal(transcript(machine, key), "$ hang\n");
    const stopped = [once(terminal, "exit"), once(worker, "exit")];

    await kernel.deliver("Close", { key });
    await Promise.all(stopped);
    pumping.live = false;
    await pumped;
    await settle(machine);
    assert.deepEqual(
      shown(machine).map(({ window }) => window.key),
      [other],
    );
    assert.equal(records(host.posted), 1);
  } finally {
    await machine.kernel.shutdown(machine.epoch);
  }
});

await test("S11 D05: an action after a program replaced the session builds on the new session", async () => {
  const machine = await boot(new Map(), ["pkgm", "reset"], reset);

  try {
    const key = await submit(machine, "reset");
    const windows = () => {
      const text = machine.host.stored.get("session/committed") ?? "";

      return session.parse(JSON.parse(Buffer.from(text, "base64").toString("utf8"))).windows;
    };
    let turns = 0;

    while (windows().length > 0 && turns < 1000) {
      await machine.kernel.run(1n);
      turns += 1;
    }

    await assert.rejects(machine.kernel.deliver("Focus", { key }));
    await settle(machine);
    assert.deepEqual(shown(machine), []);
  } finally {
    await machine.kernel.shutdown(machine.epoch);
  }
});

await test("D01 P08: a domain that stops answering is discarded within the transition bound, whatever it was asked", async () => {
  const host = await nodeHost();
  const silent = { asked: 0, terminated: 0 };
  const platform = createPlatform({
    ...host,
    bounds: { ...bounds, transitionTicks: 200n },
    transpile: () => Promise.resolve(""),
    spawn: () => {
      const port: { answer?: (message: unknown) => void } = {};

      return {
        listen: (handler) => {
          port.answer = handler;
        },
        post: () => {
          silent.asked += 1;

          if (silent.asked % 2 === 1) {
            port.answer?.({ id: 1, ok: true, value: undefined });
          }
        },
        terminate: () => {
          silent.terminated += 1;
        },
      };
    },
  });
  const closed = { tag: "err", val: { tag: "rejected", val: { reason: "closed" } } };
  const asks = [
    async (domain: string) => platform.transfer(domain, undefined, new Uint8Array(), "one"),
    async (domain: string) => platform.receive(domain, "one"),
    async (domain: string) => platform.dispatch(50n, domain, "one"),
  ];

  for (const [index, ask] of asks.entries()) {
    const prepared = await platform.prepare([], new Uint8Array(), host.profile);
    const domain = `domain-${String(index + 1)}`;

    assert.deepEqual(prepared, { tag: "ok", val: domain });
    assert.deepEqual(await ask(domain), closed);
    assert.equal(silent.terminated, index + 1);
  }
});
