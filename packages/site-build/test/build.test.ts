import { test } from "node:test";
import assert from "node:assert/strict";
import { folder, siteInputs } from "../../../scripts/tooling/index.ts";
import { decode, encode } from "../../foundation/src/index.ts";
import { build, type BuildOptions } from "../src/index.ts";

const snapshot = siteInputs(await folder("os"));

const options: BuildOptions = {
  profiles: "all",
  sourceDateEpoch: 0,
  releaseId: "fixture",
  origin: "https://example.test",
  base: "/",
  features: { system: true },
};

const projectPath = "/srv/site/content/projects/browser-os.md";
const templatePath = "/srv/site/templates/index.liquid";

function source(path: string): string {
  const value = snapshot.get(path);

  assert.ok(value, path);

  return decode(value);
}

async function failure(code: string, change: Partial<BuildOptions>, path?: string, text?: string) {
  const input = new Map(snapshot);

  if (path && text === undefined) {
    input.delete(path);
  }

  if (path && text !== undefined) {
    input.set(path, encode(text));
  }

  const result = await build(input, {
    ...options,
    ...change,
  });

  assert.equal(result.ok, false, code);
  assert.equal("files" in result, false);
  assert.equal(result.diagnostics[0]?.code, code, JSON.stringify(result.diagnostics));
  assert.ok(result.diagnostics[0].path);
}

const toolsPath = "/srv/site/content/tools.json";

void test("all profile pages, reverse references and SEO come from one immutable snapshot", async () => {
  const original = structuredClone(snapshot);
  const result = await build(snapshot, options);

  assert.ok(result.ok, JSON.stringify(result.diagnostics));
  const reverse = new Map([...snapshot].toReversed());

  assert.deepEqual(result, await build(reverse, options));
  assert.deepEqual(snapshot, original);

  for (const path of [
    "/index.html",
    "/recruiter/index.html",
    "/curious/index.html",
    "/projects/index.html",
    "/projects/browser-os/index.html",
    "/system/index.html",
    "/dev/index.html",
    "/sitemap.xml",
  ]) {
    assert.ok(result.files.has(path), path);
  }

  const root = decode(result.files.get("/index.html") ?? new Uint8Array());

  assert.ok(root.includes("application/ld+json"));
  assert.ok(root.includes("Browser OS"));
  assert.ok(root.includes("/projects/tap-tempo/"));
  const sitemap = decode(result.files.get("/sitemap.xml") ?? new Uint8Array());

  assert.ok(sitemap.includes("https://example.test/projects/browser-os/"));

  for (const path of ["/dev/", "/curious/", "/recruiter/"]) {
    assert.ok(!sitemap.includes(path));
  }
});

void test("links stay under the preview base and an explicit profile list limits output", async () => {
  const result = await build(snapshot, {
    ...options,
    base: "/s/secret/1/",
    profiles: ["curious"],
  });

  assert.ok(result.ok, JSON.stringify(result.diagnostics));
  assert.equal(result.files.has("/recruiter/index.html"), false);
  const page = result.files.get("/curious/index.html");

  assert.ok(page);
  assert.ok(decode(page).includes('href="/s/secret/1/projects/browser-os/"'));
});

void test("content and template diagnostics identify the failed check and expose no partial files", async () => {
  await failure("E_REF", {}, "/srv/site/content/projects/two.md", source(projectPath));
  await failure("E_REF", {}, projectPath, source(projectPath).replace("end = 2026", "end = 2010"));
  await failure("E_REF", {}, projectPath, source(projectPath).replace("esbuild", "missing-tool"));
  await failure("E_SCHEMA", {}, "/srv/site/content/site.json", "{}");

  await failure("E_REF", {}, toolsPath, source(toolsPath).replace("esbuild", "removed"));

  await failure("E_FACT", {}, "/srv/site/content/profiles/recruiter.json", '{"name":"Changed"}');
  await failure("E_PARSE", {}, projectPath, "broken");
  await failure("E_PARSE", {}, toolsPath, "{");
  await failure("E_MISSING", {}, "/srv/site/schema/project.json");
  await failure("E_TEMPLATE", {}, templatePath, "{{ unset }}");
  await failure("E_LIMIT", {}, templatePath, '{% include "index.liquid" %}');
  await failure("E_TODO", {}, templatePath, "TODO");
  await failure("E_PATH", { base: "/../" });
  await failure("E_PROFILE", { profiles: ["unknown"] });
  await failure("E_PROFILE", { profiles: ["curious", "curious"] });
  await failure("E_LIMIT", {}, templatePath, "a".repeat(2_000_001));
});
