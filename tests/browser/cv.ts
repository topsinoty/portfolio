import assert from "node:assert/strict";
import { test } from "node:test";
import { origin, system, withBrowser } from "./support.ts";

const routes = ["/", "/projects/", "/projects/browser-os/", "/system/", "/curious/", "/recruiter/"];

await test("U01: every CV page reads completely with scripting disabled", async () => {
  await withBrowser(async (browser) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();

    for (const route of routes) {
      const response = await page.goto(`${origin}${route}`);
      const heading = await page.locator("#workspace h1").first().textContent();
      const words = await page.locator("#workspace").innerText();

      assert.equal(response?.status(), 200, route);
      assert.ok(heading?.trim(), route);
      assert.ok(words.replaceAll("\n", " ").split(" ").filter(Boolean).length > 40, route);
    }

    assert.equal(await page.locator("#enter-system").isVisible(), false);
    await context.close();
  });
});

await test("U01: no system code is requested and no Worker starts before Enter system", async () => {
  await withBrowser(async (browser) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const requested: Array<string> = [];

    page.on("request", (request) => {
      requested.push(new URL(request.url()).pathname);
    });
    await page.goto(`${origin}/`, { waitUntil: "networkidle" });
    await page.locator("#theme").click();
    await page.goto(`${origin}/projects/`, { waitUntil: "networkidle" });
    const before = requested.filter((path) => path.startsWith(system));

    assert.deepEqual(before, []);
    assert.equal(page.workers().length, 0);
    await page.locator("#enter-system").click();
    await page.locator("html[data-system=running]").waitFor({ timeout: 120_000 });
    assert.ok(requested.includes(`${system}kernel.js`));
  });
});
