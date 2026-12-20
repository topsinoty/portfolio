import assert from "node:assert/strict";
import { test } from "node:test";
import { encode, fingerprint } from "../../foundation/src/index.ts";
import {
  descriptorSchema,
  install,
  lockBytes,
  resolveLock,
  verifyLock,
  type CatalogEntry,
  type Distribution,
} from "../src/index.ts";

const payload = encode('export const name = "fixture";');
const identity = await fingerprint(payload);

function entry(id: string, properties: Partial<CatalogEntry> = {}): CatalogEntry {
  return {
    id,
    version: "1.0.0",
    stub: false,
    license: "MIT",
    format: "js-module",
    entry: "dist/index.js",
    provides: [`${id}@1`],
    requires: [],
    uses: [],
    commands: [],
    memory: "4MB",
    ...identity,
    commit: "a".repeat(40),
    repo: `local/${id}`,
    url: `https://test.invalid/${id}`,
    ...properties,
  };
}

const fs = entry("fs");

const kernel = entry("kernel", {
  requires: ["fs@1"],
  provides: ["program@1", "os@1"],
});

const selection: Distribution = {
  core: ["kernel@1.0.0", "fs@1.0.0"],
  apps: [],
  build: ["fs@1.0.0", "kernel@1.0.0"],
};

void test("both locks are exact, dependency ordered and independent of catalog order", async () => {
  const lock = await resolveLock("browser", selection, [kernel, fs]);

  assert.deepEqual(
    lock.packages.map((item) => item.id),
    ["fs", "kernel"],
  );

  const other = await resolveLock("browser", selection, [fs, kernel]);

  assert.deepEqual(lockBytes(lock), lockBytes(other));
  assert.deepEqual(verifyLock(lockBytes(lock), other), lock);

  const stale = await resolveLock(
    "browser",
    {
      ...selection,
      core: [],
    },
    [fs, kernel],
  );

  assert.throws(() => verifyLock(lockBytes(lock), stale));
  assert.deepEqual(stale.packages, []);
  assert.equal(stale.kind, "browser");
});

void test("invalid descriptors and ambiguous or broken package graphs cannot be installed", async () => {
  const { commit, repo, url, sha256, size, ...descriptor } = fs;

  assert.ok(commit);
  assert.ok(repo);
  assert.ok(url);
  assert.ok(sha256);
  assert.ok(size);
  assert.equal(descriptorSchema.safeParse(descriptor).success, true);

  for (const change of [
    { id: "../x" },
    { entry: "/private" },
    { entry: "../x" },
    { version: "latest" },
    { provides: ["fs"] },
    { uses: ["camera@0"] },
    { stub: true },
    { claimsRoot: true },
  ]) {
    assert.equal(
      descriptorSchema.safeParse({
        ...descriptor,
        ...change,
      }).success,
      false,
    );
  }

  const invalidCatalogs = [
    [fs],
    [fs, fs, kernel],
    [
      fs,
      {
        ...kernel,
        provides: ["fs@1"],
      },
    ],
    [
      fs,
      {
        ...kernel,
        requires: ["absent@1"],
      },
    ],
    [
      {
        ...fs,
        requires: ["os@1"],
      },
      kernel,
    ],
    [
      {
        ...fs,
        commands: ["sh"],
      },
      {
        ...kernel,
        commands: ["sh"],
      },
    ],
  ];

  await Promise.all(
    invalidCatalogs.map((catalog) => assert.rejects(resolveLock("browser", selection, catalog))),
  );

  await assert.rejects(
    resolveLock(
      "browser",
      {
        ...selection,
        core: [...selection.core, "fs@1.0.0"],
      },
      [fs, kernel],
    ),
  );
});

void test("apps can share app@1 but cannot share a command or public route", async () => {
  const apps = ["qr", "bpm"].map((id) =>
    entry(id, {
      provides: ["app@1"],
      format: "js",
      commands: [id],
    }),
  );

  const choices = apps.map(({ id }) => ({
    package: `${id}@1.0.0`,
    command: id,
    route: `/apps/${id}/`,
    profiles: ["curious"],
    hidden: false,
    name: id,
    description: id,
    storage: "none",
    limits: "fixture",
  }));

  const catalog = [...apps, fs, kernel];

  const lock = await resolveLock(
    "browser",
    {
      ...selection,
      apps: choices,
    },
    catalog,
  );

  assert.equal(lock.apps.length, 2);

  await assert.rejects(
    resolveLock(
      "browser",
      {
        ...selection,
        apps: choices.map((app) => ({
          ...app,
          route: "/apps/qr/",
        })),
      },
      catalog,
    ),
  );
});

const offline = () => {
  throw new Error("unexpected download");
};

void test("installer prefers its archive and never evaluates files or repairs a bad hash silently", async () => {
  const lock = await resolveLock("build", selection, [fs, kernel]);
  const archive = new Map([[identity.sha256, payload]]);
  const result = await install(lock, archive, { download: offline });

  assert.deepEqual(result.artifacts.get(identity.sha256), payload);
  assert.ok(result.files.has("/var/lib/pkg/index.json"));
  payload.fill(0);
  await assert.rejects(install(lock, archive, { download: offline }), { message: "HASH_MISMATCH" });

  await assert.rejects(
    install(lock, new Map(), { download: () => Promise.resolve(new Response("bad")) }),
  );
});
