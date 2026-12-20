import assert from "node:assert/strict";
import { test } from "node:test";
import { folder, siteInputs } from "../../../scripts/tooling/index.ts";
import { decode } from "../../foundation/src/index.ts";
import { build } from "../src/index.ts";

void test("the published CV supports a fallback release with no system entry", async () => {
  const snapshot = siteInputs(await folder("os"));

  const options = {
    sourceDateEpoch: 0,
    releaseId: "fixture",
    origin: "https://example.test",
    base: "/",
  };

  await Promise.all(
    [true, false].map(async (system) => {
      const result = await build(snapshot, {
        ...options,
        profiles: "all",
        features: { system },
      });

      assert.ok(result.ok, JSON.stringify(result.diagnostics));
      const page = result.files.get("/index.html");

      assert.ok(page);
      const html = decode(page);

      assert.ok(html.includes("Topsinoty"));
      assert.ok(html.includes("Sample CV"));
      assert.equal(html.includes('id="enter-system"'), system);
      assert.ok(!html.includes("desktop.js"));
    }),
  );
});
