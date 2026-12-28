import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "playwright";
import { desktop, entered, origin, system, withBrowser } from "./support.ts";

async function terminal(page: Page, count: number) {
  await page.getByRole("button", { name: "New terminal" }).click();
  await page
    .locator(".window")
    .nth(count - 1)
    .waitFor();

  return page.locator(".window").nth(count - 1);
}

await test("U02: a static file server alone serves the system: enter, use and reload with no backend", async () => {
  await withBrowser(async (browser) => {
    const page = await entered(browser);
    const requests: Array<string> = [];

    page.on("request", (request) => {
      requests.push(request.method());
    });
    const window = await terminal(page, 1);

    await window.locator("input").fill("ls");
    await window.getByRole("button", { name: "Minimize" }).click();
    await window.waitFor({ state: "hidden" });
    await page.reload();
    await page.locator("html[data-system=running]").waitFor({ timeout: 30_000 });
    await page.getByRole("button", { name: "Terminal", exact: true }).click();
    await page.locator(".window").first().waitFor();

    assert.equal(await page.locator(".window input").inputValue(), "ls");
    assert.ok(requests.length > 0);
    assert.deepEqual(new Set(requests), new Set(["GET"]));
    assert.equal(new URL(page.url()).origin, origin);
  });
});

await test("D02 D03: a reload restores window keys, geometry, minimization, stacking, focus and terminal drafts", async () => {
  await withBrowser(async (browser) => {
    const page = await entered(browser);
    const first = await terminal(page, 1);
    const second = await terminal(page, 2);

    await first.locator("input").fill("echo one");
    await second.locator("input").fill("echo two");
    const placed = await desktop(page);
    const bar = second.locator(".window-bar h2");
    const box = await bar.boundingBox();

    assert.ok(box);
    await page.mouse.move(box.x + 10, box.y + 10);
    await page.mouse.down();
    await page.mouse.move(box.x + 130, box.y + 70, { steps: 4 });
    await page.mouse.up();
    await first.getByRole("button", { name: "Minimize" }).click();
    await first.waitFor({ state: "hidden" });
    const before = await desktop(page);

    await page.reload();
    await page.locator(".window").nth(1).waitFor({ state: "attached" });
    const after = await desktop(page);

    assert.equal(before.length, 2);
    assert.ok(before[0]?.hidden);
    assert.deepEqual(
      before.map((shown) => shown.input),
      ["echo one", "echo two"],
    );
    assert.notEqual(before[1]?.style, placed[1]?.style);
    assert.deepEqual(after, before);
  });
});

await test("D01: the kernel and every server run in Workers, so a hung server leaves the page and the other domains responsive", async () => {
  await withBrowser(async (browser) => {
    const page = await entered(browser);
    const loaded = await page.evaluate(() =>
      performance.getEntriesByType("resource").map((entry) => new URL(entry.name).pathname),
    );
    const workers = page.workers().map((worker) => new URL(worker.url()).pathname);
    const domains = page.workers().filter((worker) => worker.url().endsWith("domain.js"));
    const [hung, ...peers] = domains;

    assert.ok(hung);
    assert.ok(loaded.includes(`${system}desktop.js`));
    assert.equal(loaded.includes(`${system}boot.js`), false);
    assert.equal(
      loaded.some((path) => path.endsWith(".wasm")),
      false,
    );
    assert.equal(workers.filter((path) => path === `${system}kernel.js`).length, 1);
    assert.equal(domains.length, 5);

    const spinning = hung.evaluate(() => {
      const until = Date.now() + 3000;
      let spins = 0;

      while (Date.now() < until) {
        spins += 1;
      }

      return spins;
    });
    const started = performance.now();
    const answers = await Promise.all(peers.map(async (worker) => worker.evaluate(() => 1)));

    await page.getByRole("button", { name: "New terminal" }).focus();
    await page.evaluate(() => document.title);
    assert.ok(performance.now() - started < 1000);
    assert.deepEqual(answers, [1, 1, 1, 1]);
    assert.ok((await spinning) > 0);
  });
});
