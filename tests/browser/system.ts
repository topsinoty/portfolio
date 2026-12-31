import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import type { Page } from "playwright";
import * as z from "zod/mini";
import { program } from "../platform/support/programs.ts";
import { desktop, enter, entered, origin, system, withBrowser } from "./support.ts";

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
    await page.locator("html[data-system=running]").waitFor({ timeout: 120_000 });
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

await test("D01: the kernel and every server run in Workers outside the page, which loads no system image", async () => {
  await withBrowser(async (browser) => {
    const page = await entered(browser);
    const loaded = await page.evaluate(() =>
      performance.getEntriesByType("resource").map((entry) => new URL(entry.name).pathname),
    );
    const workers = page.workers().map((worker) => new URL(worker.url()).pathname);

    assert.ok(loaded.includes(`${system}desktop.js`));
    assert.equal(loaded.includes(`${system}boot.js`), false);
    assert.equal(loaded.includes(`${system}transpile.js`), false);
    assert.equal(
      loaded.some((path) => path.endsWith(".wasm")),
      false,
    );
    assert.equal(workers.filter((path) => path === `${system}kernel.js`).length, 1);
    assert.equal(workers.filter((path) => path === `${system}domain.js`).length, 6);
  });
});

const seeded = z.looseObject({ seeds: z.array(z.string()) });
const deployed = z.looseObject({ plan: seeded });

await test("D01: with a program hung, another terminal still answers, and closing the window ends its Worker", async () => {
  const hang = await program("hang", "(loop $again (br $again)) (i32.const 0)");
  const shipped = deployed.parse(JSON.parse(await readFile(`dist${system}system.json`, "utf8")));
  const plan = { ...shipped.plan, seeds: [...shipped.plan.seeds, "modules/hang.wasm"] };

  await withBrowser(async (browser) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

    await page.route(`**${system}system.json`, async (route) =>
      route.fulfill({ json: { ...shipped, plan } }),
    );
    await page.route(`**${system}modules/hang.wasm`, async (route) =>
      route.fulfill({ body: Buffer.from(hang.artifact), contentType: "application/wasm" }),
    );
    await enter(page);
    const idle = page.workers().length;
    const hung = await terminal(page, 1);

    await hung.locator("input").waitFor();
    const launched = page.waitForEvent("worker");

    await hung.locator("input").fill("hang");
    await hung.locator("input").press("Enter");
    await hung.getByText("$ hang").waitFor();
    const worker = await launched;

    const started = performance.now();
    const second = page.locator(".window[data-key=w2]");

    await page.getByRole("button", { name: "New terminal" }).click();
    await second.waitFor();
    await second.locator("input").fill("reset now");
    await second.locator("input").press("Enter");
    await second.getByText("exit 2").waitFor();
    assert.ok(performance.now() - started < 5000);

    const ended = worker.waitForEvent("close");

    await page.getByRole("button", { name: "Terminal", exact: true }).first().click();
    await page.locator(".window[data-key=w1].focused").waitFor();
    await page.locator(".window[data-key=w1]").getByRole("button", { name: "Close" }).click();
    await ended;
    await page.locator(".window[data-key=w1]").waitFor({ state: "detached" });
    assert.equal(page.workers().length, idle + 1);
    await second.locator("input").fill("still here");
    assert.equal(await second.locator("input").inputValue(), "still here");
  });
});
