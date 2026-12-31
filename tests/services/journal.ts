import assert from "node:assert/strict";
import { contract, ok, refused } from "./support/service.ts";

await contract(
  "journal",
  "os.journal",
  "S10 V02: a Record whose Origin is refused ends with that refusal and the journal keeps serving",
  async (open) => {
    const origins = [refused("DENIED"), ok({ process: "p1", module: "m1", tick: 7, roles: [] })];
    const journal = await open({ Origin: () => origins.shift() });
    const record = { category: "c", detail: "d" };

    assert.deepEqual(await journal.call("Record", record), refused("DENIED"));
    assert.deepEqual(await journal.call("Record", record), ok());
  },
);
