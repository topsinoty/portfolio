import assert from "node:assert/strict";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import paths from "node:path";
import { test } from "node:test";
import { runLine } from "../scripts/tooling/index.ts";

async function run(root: string, line: string) {
  const stream: Array<string> = [];

  const code = await runLine(root, line, {
    write(value: string) {
      stream.push(value);
    },
  });

  return {
    code,
    text: stream.join(""),
  };
}

void test("the Node host runs distribution commands on the checkout", async () => {
  const listing = await run("os", "cat /srv/site/content/site.json");

  assert.equal(listing.code, 0, listing.text);
  assert.ok(listing.text.includes('"name"'), listing.text);

  const checked = await run("os", "check");

  assert.deepEqual(checked, {
    code: 0,
    text: "No problems found\n",
  });

  const refused = await run("os", "qr");

  assert.equal(refused.code, 1);
  assert.ok(refused.text.includes("Enter system, then type qr"), refused.text);
});

void test("the Node host check reports invalid content and fails", async (t) => {
  const root = await mkdtemp(paths.join(tmpdir(), "sh-"));

  t.after(async () => rm(root, { recursive: true }));
  await cp("os", root, { recursive: true });
  await writeFile(paths.join(root, "srv/site/content/site.json"), "{}");

  const { code, text } = await run(root, "check");

  assert.equal(code, 1);
  assert.ok(text.includes("/srv/site/content/site.json"), text);
  assert.ok(text.includes("type check"), text);
});
