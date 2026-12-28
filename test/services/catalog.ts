import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import * as z from "zod/mini";
import { contract, ok, refused } from "./support/service.ts";

const release = z.object({ service: z.string(), version: z.string(), pin: z.string() });
const catalog = z.array(z.extend(release, { interface: z.string() }));
const got = z.object({ ok: z.object({ bundle: z.string() }) });

type Triple = z.infer<typeof release>;

function lexical(left: Triple, right: Triple) {
  const pairs = [
    [left.service, right.service],
    [left.version, right.version],
    [left.pin, right.pin],
  ];
  const [first = "", second = ""] = pairs.find(([one, other]) => one !== other) ?? [];

  return Number(first > second) - Number(first < second);
}

const entries = catalog.parse(
  JSON.parse(await readFile("os/share/contracts/catalog.json", "utf8")),
);

await contract(
  "catalog",
  "os.catalog",
  "S01: Catalog lists and returns pinned bundles offline, with no provider, route or grant",
  async (open) => {
    const service = await open({});
    const contracts = entries
      .map(({ service: name, version, pin }) => ({ service: name, version, pin }))
      .toSorted(lexical);

    assert.deepEqual(await service.call("List"), ok({ contracts }));

    for (const { interface: name, ...triple } of entries) {
      const { bundle } = got.parse(await service.call("Get", { contract: triple })).ok;
      const bytes = Uint8Array.fromBase64(bundle);
      const file = `os/share/contracts/bundles/${name.split("/", 2)[1] ?? ""}.json`;

      assert.equal(`sha256:${createHash("sha256").update(bytes).digest("hex")}`, triple.pin);
      assert.deepEqual(bytes, new Uint8Array(await readFile(file)));
    }

    assert.deepEqual(service.calls, []);
  },
);

await contract(
  "catalog",
  "os.catalog",
  "S01 V02: Get refuses an untrusted triple with MISSING and a malformed one with INVALID",
  async (open) => {
    const service = await open({});
    const [first] = entries;

    assert.ok(first);

    const known = release.parse(first);

    for (const wrong of [{ service: "os.none#None" }, { version: "9.9.9" }, { pin: "sha256:00" }]) {
      const asked = { contract: { ...known, ...wrong } };

      assert.deepEqual(await service.call("Get", asked), refused("MISSING"));
    }

    for (const empty of [{ service: "" }, { version: "" }, { pin: "" }]) {
      const asked = { contract: { ...known, ...empty } };

      assert.deepEqual(await service.call("Get", asked), refused("INVALID"));
    }
  },
);
