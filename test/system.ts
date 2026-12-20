import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { AxeBuilder } from "@axe-core/playwright";
import type { Browser, Page } from "playwright";
import { logger } from "../packages/foundation/node/index.ts";
import { sequence } from "../packages/foundation/src/index.ts";
import { folder, staticServer } from "../scripts/tooling/index.ts";
import { forBrowsers } from "./browsers.ts";

const reports = "build/reports/";
const enterButton = "#enter-system";
const cv = "#workspace";
const server = staticServer(await folder("dist"));

await mkdir(reports, { recursive: true });

async function accessible(page: Page) {
  const report = await new AxeBuilder({ page }).analyze();

  const violations = report.violations.map((item) => ({
    rule: item.id,
    target: item.nodes.slice(0, 4).map((node) => node.target),
  }));

  assert.deepEqual(violations, [], JSON.stringify(violations));
}

async function type(page: Page, line: string) {
  await page.keyboard.type(line);
  await page.keyboard.press("Enter");
}

async function terminalText(page: Page, text: string) {
  await page.locator(".window.focused .tty").filter({ hasText: text }).waitFor({ timeout: 15_000 });
}

async function enter(page: Page) {
  await page.locator(enterButton).click();
  await page.locator("html[data-system=running]").waitFor({ timeout: 20_000 });
  assert.equal(await page.locator(enterButton).isVisible(), false);
  assert.ok(await page.locator(".bar-fact").first().isVisible());
}

async function useTerminal(page: Page) {
  await page.keyboard.press("Alt+Enter");
  await page.locator(".window.focused .tty").waitFor();
  await terminalText(page, "$");
  await type(page, "ls /srv/site");
  await terminalText(page, "templates/");
  await type(page, "cat /var/log/boot.log");
  await terminalText(page, "Ready");
  await type(page, "missing-command");
  await terminalText(page, "command not found");
}

async function useEditor(page: Page) {
  await type(page, "open /home/visitor/notes.txt");
  const editor = page.locator(".window.focused .editor-text");

  await editor.waitFor();
  assert.equal(await page.locator(cv).isVisible(), false);
  await editor.fill("hello from the editor");
  await page.locator(".window.focused .editor-status").filter({ hasText: "Not saved" }).waitFor();
  await page.keyboard.press("Control+s");
  await page.locator(".window.focused .editor-status").filter({ hasText: "Saved" }).waitFor();
}

async function closeWindows(page: Page) {
  await page.keyboard.press("Alt+1");
  assert.ok(await page.locator(cv).isVisible());
  const before = await page.locator(".window").count();

  await page.locator(".window.focused [aria-label^='Close']").click();

  await page.waitForFunction(
    (count) => document.querySelectorAll(".window").length === count - 1,
    before,
  );
}

async function exit(page: Page) {
  await page.locator(".exit-system").click();
  await page.locator("html:not([data-system])").waitFor();
  assert.equal(await page.locator(".window").count(), 0);
  assert.ok(await page.locator(enterButton).isVisible());
  assert.ok(await page.locator(cv).isVisible());
}

async function visit(browser: Browser, origin: string) {
  const context = await browser.newContext({
    viewport: {
      width: 1280,
      height: 900,
    },
    reducedMotion: "reduce",
  });

  const page = await context.newPage();
  const problems: Array<string> = [];
  const name = browser.browserType().name();

  page.on("pageerror", (error) => {
    problems.push(error.message);
  });

  page.on("console", (message) => {
    if (message.type() === "error") {
      problems.push(message.text());
    }
  });

  try {
    await page.goto(`${origin}/`);
    await enter(page);
    await useTerminal(page);
    await page.screenshot({ path: `${reports}${name}-system-terminal.png` });
    await accessible(page);
    await useEditor(page);
    await page.screenshot({ path: `${reports}${name}-system-editor.png` });
    await accessible(page);
    await closeWindows(page);
    await exit(page);
    assert.deepEqual(problems, []);

    logger.info(
      name,
      browser.version(),
      "entered, ran commands, edited, closed and exited the system",
    );
  } finally {
    await context.close();
  }
}

server.listen(0, "127.0.0.1");
await once(server, "listening");

try {
  const address = server.address();

  assert.ok(address && typeof address !== "string");
  const origin = `http://127.0.0.1:${String(address.port)}`;

  await forBrowsers(async (browser) => {
    await sequence([origin], async (item) => visit(browser, item));
  });
} finally {
  server.close();
}
