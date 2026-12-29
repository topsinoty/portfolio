import assert from "node:assert/strict";
import { loader, manifest } from "./support/loader.ts";
import { contract, ok, refused } from "./support/service.ts";

const app = { module: "sha256:app" };
const other = { module: "sha256:other" };

await contract(
  "pkgm",
  "os.packages",
  "S02: the same bytes twice keep one record, and nothing is staged or started",
  async (open) => {
    const host = loader();
    const packages = await open(host.imports);
    const artifact = host.artifact("app");

    assert.deepEqual(await packages.call("Install", artifact), ok(app));
    const stored = new Map(host.stored);

    assert.deepEqual(await packages.call("Install", artifact), ok(app));
    assert.deepEqual(host.stored, stored);
    assert.deepEqual(await packages.call("ListInstalled"), ok({ modules: [app.module] }));

    const called = packages.calls.map(({ operation }) => operation);

    assert.deepEqual(new Set(called), new Set(["Inspect", "Put", "List"]));
  },
);

await contract(
  "pkgm",
  "os.packages",
  "S02 V02: a damaged artifact or an interrupted retention changes nothing",
  async (open) => {
    const host = loader();
    const put = { serve: host.imports.Put };
    const packages = await open({ ...host.imports, Put: (value) => put.serve(value) });
    const damaged = new TextEncoder().encode("damaged").toBase64();

    await packages.call("Install", host.artifact("app"));
    const stored = new Map(host.stored);

    assert.deepEqual(await packages.call("Install", { artifact: damaged }), refused("INVALID"));
    put.serve = () => refused("EXHAUSTED");
    assert.deepEqual(await packages.call("Install", host.artifact("other")), refused("EXHAUSTED"));
    assert.deepEqual(host.stored, stored);
    assert.deepEqual(await packages.call("ListInstalled"), ok({ modules: [app.module] }));
  },
);

await contract(
  "pkgm",
  "os.packages",
  "S03: installed IDs are sorted, and Describe returns the manifest it verified again",
  async (open) => {
    const host = loader();
    const packages = await open(host.imports);

    for (const name of ["b", "c", "a"]) {
      await packages.call("Install", host.artifact(name));
    }

    assert.deepEqual(
      await packages.call("ListInstalled"),
      ok({ modules: ["sha256:a", "sha256:b", "sha256:c"] }),
    );
    assert.deepEqual(
      await packages.call("Describe", { module: "sha256:b" }),
      ok({ manifest: manifest("b") }),
    );
    assert.deepEqual(await packages.call("Describe", app), refused("MISSING"));
    host.verified.clear();
    assert.deepEqual(await packages.call("Describe", { module: "sha256:b" }), refused("INVALID"));
  },
);

await contract(
  "pkgm",
  "os.packages",
  "S03: Start with a missing dependency keeps the installation, and a retry succeeds",
  async (open) => {
    const host = loader();
    const packages = await open(host.imports);

    await packages.call("Install", host.artifact("app", ["other"]));
    assert.deepEqual(await packages.call("Start", app), refused("MISSING"));
    assert.deepEqual(await packages.call("ListInstalled"), ok({ modules: [app.module] }));
    assert.deepEqual(await packages.call("Start", other), refused("MISSING"));
    await packages.call("Install", host.artifact("other"));
    assert.deepEqual(
      await packages.call("Start", other),
      ok({ instance: "instance:sha256:other" }),
    );
    assert.deepEqual(await packages.call("Start", app), ok({ instance: "instance:sha256:app" }));
  },
);

await contract(
  "pkgm",
  "os.packages",
  "S03: Remove refuses live use with BUSY and releases the contents after stop",
  async (open) => {
    const host = loader();
    const packages = await open(host.imports);
    const artifact = host.artifact("app");

    await packages.call("Install", artifact);
    await packages.call("Install", host.artifact("other"));
    await packages.call("Start", app);
    const stored = new Map(host.stored);

    assert.deepEqual(await packages.call("Remove", app), refused("BUSY"));
    assert.deepEqual(host.stored, stored);
    host.live.clear();
    assert.deepEqual(await packages.call("Remove", app), ok());
    assert.deepEqual(await packages.call("Remove", other), ok());
    assert.equal(host.staged.size, 0);
    assert.deepEqual(await packages.call("ListInstalled"), ok({ modules: [] }));
    assert.equal(host.stored.size, 0);
    assert.deepEqual(await packages.call("Remove", app), refused("MISSING"));
    assert.deepEqual(await packages.call("Start", app), refused("MISSING"));
  },
);

await contract(
  "pkgm",
  "os.packages",
  "S03 V02: retained bytes that verify as another module are refused and never started",
  async (open) => {
    const host = loader();
    const packages = await open(host.imports);
    const { artifact } = host.artifact("app");

    await packages.call("Install", { artifact });
    host.verified.set(artifact, manifest("other"));
    assert.deepEqual(await packages.call("Describe", app), refused("INVALID"));
    assert.deepEqual(await packages.call("Start", app), refused("INVALID"));
    assert.equal(host.live.size, 0);
  },
);

await contract(
  "pkgm",
  "os.packages",
  "S14: only what the visitor allowed is made ready again, in order of name, and one that cannot be is named",
  async (open) => {
    const host = loader();
    const first = await open(host.imports);
    const damaged = host.artifact("b");

    for (const artifact of [host.artifact("c"), host.artifact("a"), damaged, host.artifact("d")]) {
      await first.call("Install", artifact);
    }

    assert.equal(host.approved.size, 0);
    assert.deepEqual(await first.call("Allow", app), refused("MISSING"));

    for (const name of ["c", "a", "b"]) {
      assert.deepEqual(await first.call("Allow", { module: `sha256:${name}` }), ok());
    }

    host.verified.delete(damaged.artifact);
    host.approved.clear();
    host.staged.clear();
    const second = await open(host.imports);

    assert.deepEqual(await second.call("Resume"), ok({ name: "a" }));
    assert.deepEqual(
      await second.call("Resume", { after: "a" }),
      ok({ name: "b", reason: "INVALID" }),
    );
    assert.deepEqual(await second.call("Resume", { after: "b" }), ok({ name: "c" }));
    assert.deepEqual(await second.call("Resume", { after: "c" }), ok());
    assert.deepEqual(host.approved, new Set(["sha256:a", "sha256:c"]));
  },
);
