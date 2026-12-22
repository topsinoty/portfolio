import assert from "node:assert/strict";
import type { Browser, Page } from "playwright";
import { installHello } from "./fixture.ts";
import { focusedTty, terminalText, testOrigins, type, viewport } from "./browsers.ts";

const origin = testOrigins.site;

async function tamper(page: Page, path: string) {
  await page.route(`**${path}`, async (route) => {
    const response = await route.fetch();
    const body = await response.body();

    await route.fulfill({
      response,
      body: Buffer.from(body.map((byte, place) => (place === 0 ? byte ^ 1 : byte))),
    });
  });
}

async function withPage(browser: Browser, run: (page: Page) => Promise<void>) {
  const context = await browser.newContext({ viewport });

  try {
    await run(await context.newPage());
  } finally {
    await context.close();
  }
}

export async function refusesTamperedBoot(browser: Browser, path: string) {
  await withPage(browser, async (page) => {
    await tamper(page, path);
    await page.goto(`${origin}/`);
    await page.locator("#enter-system").click();
    await page.locator("#boot [data-state=failed]").waitFor();
    await page.locator("#boot button", { hasText: "Retry" }).waitFor();
    assert.equal(await page.locator(".window").count(), 0);
    assert.equal(await page.locator("html[data-system]").count(), 0);
  });
}

export async function refusesTamperedFile(browser: Browser, source: string) {
  await withPage(browser, async (page) => {
    await tamper(page, "/_os/usr/share/doc/topsinoty.com/testing.md");
    await page.goto(`${origin}/`);
    await page.locator("#enter-system").click();
    await page.locator("html[data-system=running]").waitFor({ timeout: 30_000 });
    await page.keyboard.press("Alt+Enter");
    await page.locator(focusedTty).waitFor();
    await terminalText(page, "$");
    await installHello(page, source);
    await type(page, "hello read /usr/share/doc/topsinoty.com/testing.md");
    await terminalText(page, "HASH_MISMATCH");
  });
}
