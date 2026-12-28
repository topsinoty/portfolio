import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as z from "zod/mini";
import { contract, ok, refused } from "./support/service.ts";

const release = z.object({ service: z.string(), version: z.string(), pin: z.string() });
const asked = z.object({ contract: release });
const catalog = z.array(z.extend(release, { interface: z.string() }));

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
  "pkgm",
  "os.catalog",
  "S01: Catalog lists the loader's releases in lexical order and returns their exact bytes",
  async (open) => {
    const releases = entries.map(({ service, version, pin }) => ({ service, version, pin }));
    const bundles = new Map(
      await Promise.all(
        entries.map(async ({ interface: name, pin }): Promise<[string, string]> => {
          const file = `os/share/contracts/bundles/${name.split("/", 2)[1] ?? ""}.json`;
          const data = new Uint8Array(await readFile(file));

          return [pin, data.toBase64()];
        }),
      ),
    );
    const service = await open({
      ListReleases: () => ok({ contracts: releases.toReversed() }),
      GetRelease: (value) => ok({ bundle: bundles.get(asked.parse(value).contract.pin) }),
    });

    assert.deepEqual(await service.call("List"), ok({ contracts: releases.toSorted(lexical) }));

    for (const triple of releases) {
      const found = await service.call("Get", { contract: triple });

      assert.deepEqual(found, ok({ bundle: bundles.get(triple.pin) }));
    }
  },
);

await contract(
  "pkgm",
  "os.catalog",
  "S01 V02: Catalog passes on what the loader refuses",
  async (open) => {
    const service = await open({
      ListReleases: () => refused("DENIED"),
      GetRelease: () => refused("MISSING"),
    });
    const untrusted = { service: "os.none#None", version: "1", pin: "sha256:00" };

    assert.deepEqual(await service.call("List"), refused("DENIED"));
    assert.deepEqual(await service.call("Get", { contract: untrusted }), refused("MISSING"));
  },
);
