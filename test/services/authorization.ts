import assert from "node:assert/strict";
import { contract, ok, refused } from "./support/service.ts";

function right(subject: string, action: string, target = "os.files#Files") {
  return { right: { subject, target, action } };
}

await contract(
  "authorization",
  "os.authorization",
  "S04 I02: only the subject may request, and only a right the rules approve reaches the kernel",
  async (open) => {
    const service = await open({
      Origin: () => ok({ process: "p1", tick: 1 }),
      Grant: () => ok({ grant: "g1" }),
    });

    assert.deepEqual(
      await service.call("Request", right("p1", "Read")),
      ok({ allowed: true, grant: "g1" }),
    );
    assert.deepEqual(
      service.calls.filter(({ operation }) => operation === "Grant"),
      [{ operation: "Grant", input: right("p1", "Read") }],
    );

    assert.deepEqual(await service.call("Request", right("p1", "Restore")), ok({ allowed: false }));
    assert.deepEqual(
      await service.call("Request", right("p1", "Grant", "os.kernel#Kernel")),
      ok({ allowed: false }),
    );
    assert.deepEqual(await service.call("Request", right("p2", "Read")), refused("DENIED"));
    assert.equal(service.calls.filter(({ operation }) => operation === "Grant").length, 1);
  },
);

await contract(
  "authorization",
  "os.authorization",
  "S04: only the holder may withdraw a grant, through one kernel revocation",
  async (open) => {
    const caller = { process: "p1" };
    const service = await open({
      Origin: () => ok({ ...caller, tick: 1 }),
      Grant: () => ok({ grant: "g1" }),
      Revoke: () => ok(),
    });

    await service.call("Request", right("p1", "Read"));
    caller.process = "p2";
    assert.deepEqual(await service.call("Withdraw", { grant: "g1" }), refused("DENIED"));
    caller.process = "p1";
    assert.deepEqual(await service.call("Withdraw", { grant: "g2" }), refused("MISSING"));
    assert.deepEqual(await service.call("Withdraw", { grant: "g1" }), ok());
    assert.deepEqual(await service.call("Withdraw", { grant: "g1" }), refused("MISSING"));
    assert.deepEqual(
      service.calls.filter(({ operation }) => operation === "Revoke"),
      [{ operation: "Revoke", input: { grant: "g1" } }],
    );
  },
);

await contract(
  "authorization",
  "os.authorization",
  "S04 V02: a Grant the kernel refuses leaves no grant to withdraw",
  async (open) => {
    const service = await open({
      Origin: () => ok({ process: "p1", tick: 1 }),
      Grant: () => refused("DENIED"),
    });

    assert.deepEqual(await service.call("Request", right("p1", "Read")), refused("DENIED"));
    assert.deepEqual(await service.call("Withdraw", { grant: "g1" }), refused("MISSING"));
  },
);
