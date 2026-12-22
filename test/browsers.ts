import assert from "node:assert/strict";
import { AxeBuilder } from "@axe-core/playwright";
import { chromium, webkit, type Browser, type BrowserType, type Page } from "playwright";
import { sequence } from "~/usr/lib/runtime/core";

export const viewport = {
  width: 1280,
  height: 900,
};

export const testOrigins = { site: "http://127.0.0.1:4393" };

export const focusedTty = ".window.focused .tty";

function launch(engine: BrowserType) {
  const path = process.env["WEBKIT_EXECUTABLE"];

  return engine.launch(engine === webkit && path ? { executablePath: path } : {});
}

export async function forBrowsers(run: (browser: Browser) => Promise<void>) {
  await sequence([chromium, webkit], async (engine) => {
    const browser = await launch(engine);

    try {
      await run(browser);
    } finally {
      await browser.close();
    }
  });
}

export async function accessible(page: Page) {
  const report = await new AxeBuilder({ page }).analyze();

  const violations = report.violations.map((item) => ({
    rule: item.id,
    target: item.nodes.slice(0, 4).map((node) => node.target),
  }));

  assert.deepEqual(violations, [], JSON.stringify(violations));
}

export async function type(page: Page, line: string) {
  await page.keyboard.type(line);
  await page.keyboard.press("Enter");
}

export async function terminalText(page: Page, text: string, timeout = 15_000) {
  await page.locator(focusedTty).filter({ hasText: text }).waitFor({ timeout });
}
