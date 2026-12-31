import assert from "node:assert/strict";
import { DescribeOutput } from "@contracts/packages";
import * as z from "zod/mini";
import { artifact, sources } from "./support/packages.ts";
import { called, contract, ok, refused } from "./support/service.ts";

const reset = { module: "reset" };
const description = z.object({ ok: DescribeOutput });
const served = {
  "modules/reset.wasm": await artifact("reset"),
  "modules/journal.wasm": await artifact("journal"),
  "https://example.com/terminal.wasm": await artifact("terminal"),
  "/home/visitor/reset.wasm": await artifact("reset"),
  "modules/damaged.wasm": new TextEncoder().encode("damaged").toBase64(),
};

function install(address: string) {
  return { address };
}

await contract(
  "pkgm",
  "os.packages",
  "S02: an address installed before returns its name without fetching again, and nothing is staged",
  async (open) => {
    const host = sources(served);
    const packages = await open(host.imports);

    assert.deepEqual(await packages.call("Install", install("modules/reset.wasm")), ok(reset));
    const stored = new Map(host.stored);
    const fetched = packages.calls.find(({ operation }) => operation === "Open");

    assert.deepEqual(fetched?.input, { address: "modules/reset.wasm" });
    packages.calls.length = 0;
    assert.deepEqual(await packages.call("Install", install("modules/reset.wasm")), ok(reset));
    assert.deepEqual(host.stored, stored);
    assert.ok(packages.calls.every(({ operation }) => operation !== "Open"));
    assert.deepEqual(await packages.call("ListInstalled"), ok({ modules: ["reset"] }));
    assert.equal(host.staged.size, 0);
  },
);

await contract(
  "pkgm",
  "os.packages",
  "S02: a path is read through Files and any other address is fetched through Network unchanged",
  async (open) => {
    const host = sources(served);
    const packages = await open(host.imports);

    assert.deepEqual(
      await packages.call("Install", install("/home/visitor/reset.wasm")),
      ok(reset),
    );
    assert.deepEqual(packages.calls.find(({ operation }) => operation === "Read")?.input, {
      path: "/home/visitor/reset.wasm",
    });
    assert.deepEqual(
      await packages.call("Install", install("https://example.com/terminal.wasm")),
      ok({ module: "terminal" }),
    );
    assert.deepEqual(packages.calls.find(({ operation }) => operation === "Open")?.input, {
      address: "https://example.com/terminal.wasm",
    });
  },
);

await contract(
  "pkgm",
  "os.packages",
  "S02 V02: bytes that hold no manifest or a retention that is refused keep nothing",
  async (open) => {
    const host = sources(served);
    const put = { serve: host.imports.Put };
    const packages = await open({ ...host.imports, Put: (value) => put.serve(value) });

    await packages.call("Install", install("modules/reset.wasm"));
    const stored = new Map(host.stored);

    assert.deepEqual(
      await packages.call("Install", install("modules/damaged.wasm")),
      refused("INVALID"),
    );
    put.serve = () => refused("EXHAUSTED");
    assert.deepEqual(
      await packages.call("Install", install("modules/journal.wasm")),
      refused("EXHAUSTED"),
    );
    assert.deepEqual(host.stored, stored);
    assert.deepEqual(await packages.call("ListInstalled"), ok({ modules: ["reset"] }));
  },
);

await contract(
  "pkgm",
  "os.packages",
  "S03 S14: Allow stages exactly the needs the manifest declares, and a reinstall must be allowed again",
  async (open) => {
    const host = sources(served);
    const packages = await open(host.imports);

    assert.deepEqual(await packages.call("Allow", reset), refused("MISSING"));
    await packages.call("Install", install("modules/reset.wasm"));
    assert.deepEqual(await packages.call("Allow", reset), ok());
    assert.deepEqual(host.staged.get("reset"), [{ target: "os.session#Session", action: "Save" }]);

    host.staged.clear();
    await packages.call("Install", install("/home/visitor/reset.wasm"));
    assert.deepEqual(await packages.call("Resume"), ok());
    assert.equal(host.staged.size, 0);
  },
);

await contract(
  "pkgm",
  "os.packages",
  "S03 S14: Resume stages again only what was allowed, in order of name, and names one that cannot be",
  async (open) => {
    const host = sources(served);
    const first = await open(host.imports);

    for (const address of ["modules/reset.wasm", "modules/journal.wasm"]) {
      await first.call("Install", install(address));
    }

    await first.call("Install", install("https://example.com/terminal.wasm"));
    await first.call("Allow", reset);
    await first.call("Allow", { module: "journal" });

    const [journal] = host.stored.keys().filter((key) => key.includes("journal"));

    assert.ok(journal);
    host.stored.set(journal, served["modules/damaged.wasm"]);
    host.staged.clear();
    const second = await open(host.imports);

    assert.deepEqual(await second.call("Resume"), ok({ name: "journal", reason: "INVALID" }));
    assert.deepEqual(await second.call("Resume", { after: "journal" }), ok({ name: "reset" }));
    assert.deepEqual(await second.call("Resume", { after: "reset" }), ok());
    assert.deepEqual(host.staged.keys().toArray(), ["reset"]);
  },
);

await contract(
  "pkgm",
  "os.packages",
  "S03: Describe reads an installed manifest, and Remove forgets the module and unstages it",
  async (open) => {
    const host = sources(served);
    const packages = await open(host.imports);

    await packages.call("Install", install("modules/reset.wasm"));
    await packages.call("Allow", reset);
    const { ok: described } = description.parse(await packages.call("Describe", reset));

    assert.equal(described.manifest.name, reset.module);
    assert.deepEqual(await packages.call("Remove", reset), ok());
    assert.equal(host.staged.size, 0);
    assert.deepEqual(await packages.call("ListInstalled"), ok({ modules: [] }));
    assert.equal(host.stored.size, 0);
    assert.deepEqual(await packages.call("Remove", reset), refused("MISSING"));
    assert.deepEqual(await packages.call("Describe", reset), refused("MISSING"));
  },
);

await contract(
  "pkgm",
  "os.packages",
  "S04: a caller its policy does not allow is DENIED, and Resume is open to any caller",
  async (open) => {
    const host = sources(served);
    const packages = await open({ ...host.imports, ...called() });

    assert.deepEqual(
      await packages.call("Install", install("modules/reset.wasm")),
      refused("DENIED"),
    );
    assert.deepEqual(await packages.call("Resume"), ok());
    assert.deepEqual(host.stored.size, 0);
  },
);
