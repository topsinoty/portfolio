import assert from "node:assert/strict";
import * as z from "zod/mini";
import { processes, role } from "./support/processes.ts";
import { contract, ok, refused } from "./support/service.ts";

const watched = z.object({ ok: z.object({ watch: z.string() }) });
const lastTick = 2 ** 53;
const self = { process: "p1", interval: 10 };

type Calls = ReadonlyArray<{ operation: string }>;

function made(calls: Calls) {
  return calls.map(({ operation }) => operation);
}

function count(calls: Calls, wanted: string) {
  return calls.filter(({ operation }) => operation === wanted).length;
}

await contract(
  "supervisor",
  "os.supervisor",
  "S09 I02: observations bind to the authenticated target, and a forged renewal is denied and moves nothing",
  async (open) => {
    const host = processes("p1");
    const supervisor = await open(host.imports);

    host.origin.process = "p2";
    assert.deepEqual(await supervisor.call("Watch", self), refused("DENIED"));
    host.origin.process = "p1";
    const watch = watched.parse(await supervisor.call("Watch", self)).ok;

    Object.assign(host.origin, { process: "p2", tick: 5 });
    assert.deepEqual(await supervisor.call("Progress", watch), refused("DENIED"));
    assert.deepEqual(await supervisor.call("Unwatch", watch), refused("DENIED"));
    host.origin.process = "p1";
    assert.deepEqual(await supervisor.call("Progress", { watch: "none" }), refused("MISSING"));
    host.origin.tick = 10;
    await supervisor.call("Investigate");
    assert.equal(count(supervisor.calls, "Inspect"), 1);
  },
);

await contract(
  "supervisor",
  "os.supervisor",
  "S09: a role the caller does not serve is denied",
  async (open) => {
    const host = processes("p1");
    const supervisor = await open(host.imports);

    host.serving.process = "p2";
    assert.deepEqual(await supervisor.call("Watch", { ...self, role }), refused("DENIED"));
  },
);

await contract(
  "supervisor",
  "os.supervisor",
  "S09 P02: deadlines count from the kernel tick, expire at equality and never overflow",
  async (open) => {
    const host = processes("p1");
    const supervisor = await open(host.imports);

    assert.deepEqual(await supervisor.call("Watch", { ...self, interval: 0 }), refused("INVALID"));
    host.origin.tick = lastTick - 5;
    assert.deepEqual(await supervisor.call("Watch", self), refused("INVALID"));
    host.origin.tick = 100;
    const watch = watched.parse(await supervisor.call("Watch", self)).ok;

    host.origin.tick = 105;
    assert.deepEqual(await supervisor.call("Progress", watch), ok());
    host.origin.tick = 114;
    await supervisor.call("Investigate");
    assert.deepEqual(made(supervisor.calls), []);
    host.origin.tick = 115;
    await supervisor.call("Investigate");
    assert.equal(made(supervisor.calls)[0], "Inspect");
  },
);

await contract(
  "supervisor",
  "os.supervisor",
  "S09: expiry triggers investigation, and a target already ended is never killed",
  async (open) => {
    const host = processes("p1", "TERMINATED");
    const supervisor = await open(host.imports);

    host.ends.set("p1", "EXITED");
    await supervisor.call("Watch", self);
    host.origin.tick = 10;
    await supervisor.call("Investigate");
    assert.deepEqual(made(supervisor.calls), ["Inspect", "Wait", "Record"]);
  },
);

await contract(
  "supervisor",
  "os.supervisor",
  "S09 V02: a hung target is isolated, stopped, confirmed, restarted and reported once",
  async (open) => {
    const host = processes("p1");
    const supervisor = await open(host.imports);

    await supervisor.call("Watch", { ...self, role });
    const before = supervisor.calls.length;

    host.origin.tick = 10;
    await supervisor.call("Investigate");
    host.origin.tick = 50;
    await supervisor.call("Investigate");

    const recovery = supervisor.calls
      .slice(before)
      .filter(({ operation }) => operation !== "Record");

    assert.deepEqual(recovery, [
      { operation: "Inspect", input: { target: "p1" } },
      { operation: "Suspend", input: { target: "p1" } },
      { operation: "Kill", input: { process: "p1" } },
      { operation: "Wait", input: { process: "p1" } },
      { operation: "Require", input: { role } },
    ]);
    assert.equal(count(supervisor.calls, "Record"), 1);
  },
);

await contract(
  "supervisor",
  "os.supervisor",
  "S09 V02: a target whose cleanup is unconfirmed, or that is gone, is reported once and not restarted",
  async (open) => {
    const stuck = processes("p1");
    const gone = processes("p1");

    stuck.cleanup.isStuck = true;

    for (const host of [stuck, gone]) {
      const supervisor = await open(host.imports);

      await supervisor.call("Watch", { ...self, role });

      if (host === gone) {
        host.states.clear();
      }

      host.origin.tick = 10;
      await supervisor.call("Investigate");
      assert.equal(count(supervisor.calls, "Require"), 1);
      assert.equal(count(supervisor.calls, "Kill"), host === gone ? 0 : 1);
      assert.equal(count(supervisor.calls, "Record"), 1);
    }
  },
);

await contract(
  "supervisor",
  "os.supervisor",
  "S09: restarts of one role are bounded at three while every hung target is still stopped",
  async (open) => {
    const host = processes("p0");
    const supervisor = await open(host.imports);
    const restarts: Array<number> = [];

    for (const round of [0, 1, 2, 3, 4]) {
      const process = `p${String(round)}`;

      Object.assign(host.origin, { process, tick: round * 100 });
      host.serving.process = process;
      host.states.set(process, "ACTIVE");
      await supervisor.call("Watch", { ...self, process, role });
      const before = count(supervisor.calls, "Require");

      host.origin.tick += 10;
      await supervisor.call("Investigate");
      restarts.push(count(supervisor.calls, "Require") - before);
    }

    assert.deepEqual(restarts, [1, 1, 1, 0, 0]);
    assert.equal(count(supervisor.calls, "Kill"), 5);
    assert.equal(count(supervisor.calls, "Record"), 5);
  },
);

await contract("supervisor", "os.supervisor", "S09: Unwatch ends observation", async (open) => {
  const host = processes("p1");
  const supervisor = await open(host.imports);
  const watch = watched.parse(await supervisor.call("Watch", self)).ok;

  assert.deepEqual(await supervisor.call("Unwatch", watch), ok());
  host.origin.tick = 10;
  await supervisor.call("Investigate");
  assert.deepEqual(made(supervisor.calls), []);
  assert.deepEqual(await supervisor.call("Progress", watch), refused("MISSING"));
});

await contract(
  "supervisor",
  "os.supervisor",
  "S09 D05: a report the journal refuses is kept and recorded once, without a second recovery",
  async (open) => {
    const host = processes("p1");
    const answers = [refused("BUSY"), ok(), ok()];
    const supervisor = await open({ ...host.imports, Record: () => answers.shift() });

    await supervisor.call("Watch", { ...self, role });
    host.origin.tick = 10;
    assert.deepEqual(await supervisor.call("Investigate"), refused("BUSY"));
    assert.deepEqual(await supervisor.call("Investigate"), ok());
    assert.deepEqual(await supervisor.call("Investigate"), ok());

    const reports = supervisor.calls.filter(({ operation }) => operation === "Record");

    assert.equal(reports.length, 2);
    assert.deepEqual(reports[1], reports[0]);
    assert.equal(
      reports[0]?.input["detail"],
      "p1 missed its deadline while active; ended killed; os.files#Files restarted as files",
    );
    assert.equal(count(supervisor.calls, "Kill"), 1);
    assert.equal(count(supervisor.calls, "Require"), 2);
  },
);

await contract(
  "supervisor",
  "os.supervisor",
  "S09: a refused restart uses none of the three",
  async (open) => {
    const host = processes("p0");
    const loader = { isRefusing: false };
    const supervisor = await open({
      ...host.imports,
      Require: () => (loader.isRefusing ? refused("MISSING") : ok({ instance: "files" })),
    });
    const restarts: Array<number> = [];

    for (const round of [0, 1, 2, 3, 4]) {
      const process = `p${String(round)}`;

      Object.assign(host.origin, { process, tick: round * 100 });
      host.serving.process = process;
      host.states.set(process, "ACTIVE");
      await supervisor.call("Watch", { ...self, process, role });
      const before = count(supervisor.calls, "Require");

      loader.isRefusing = round === 0;
      host.origin.tick += 10;
      await supervisor.call("Investigate");
      loader.isRefusing = false;
      restarts.push(count(supervisor.calls, "Require") - before);
    }

    assert.deepEqual(restarts, [1, 1, 1, 1, 0]);
  },
);

await contract(
  "supervisor",
  "os.supervisor",
  "S09: expired watches are investigated in the order they were made",
  async (open) => {
    const host = processes("p1");
    const supervisor = await open(host.imports);
    const targets = Array.from({ length: 11 }, (_, index) => `p${String(index + 1)}`);

    for (const process of targets) {
      host.origin.process = process;
      host.states.set(process, "ACTIVE");
      await supervisor.call("Watch", { ...self, process });
    }

    host.origin.tick = 10;
    await supervisor.call("Investigate");

    const inspected = supervisor.calls.filter(({ operation }) => operation === "Inspect");

    assert.deepEqual(
      inspected.map(({ input }) => input["target"]),
      targets,
    );
  },
);
