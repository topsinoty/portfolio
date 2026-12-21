import { json } from "node:stream/consumers";
import { sourceSchema } from "@packages/release/node";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { AxeBuilder } from "@axe-core/playwright";
import type { Browser, Page } from "playwright";
import { logger } from "@packages/core/node";
import {
  originEnvironment,
  localServices,
  startOrigins,
  testOrigins,
} from "@packages/site-worker/node";
import { buildSite } from "~/boot/node";
import { forBrowsers } from "./browsers.ts";

const reports = "build/reports/";
const focusedTty = ".window.focused .tty";
const previewView = ".preview-view";
const editorStatus = ".window.focused .editor-status";
const editorText = ".window.focused .editor-text";
const enterButton = "#enter-system";
const runningSystem = "html[data-system=running]";
const cv = "#workspace";

const source = sourceSchema.parse(await json(process.stdin));
const { files } = await buildSite(source, originEnvironment(testOrigins));
const services = await localServices(files, testOrigins);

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

async function terminalText(page: Page, text: string, timeout = 15_000) {
  await page.locator(focusedTty).filter({ hasText: text }).waitFor({ timeout });
}

async function enter(page: Page) {
  await page.locator(enterButton).click();
  await page.locator(runningSystem).waitFor({ timeout: 20_000 });
  assert.equal(await page.locator(enterButton).isVisible(), false);
  assert.ok(await page.locator(".bar-fact").first().isVisible());
}

async function useSiteLinks(page: Page, origin: string) {
  const windows = await page.locator(".window").count();
  const navigation = page.getByRole("navigation", { name: "Main" });

  await navigation.getByRole("link", { name: "Projects" }).click();
  await page.waitForURL(`${origin}/projects/`);
  await page.getByRole("heading", { name: "All projects." }).waitFor();
  await navigation.getByRole("link", { name: "System" }).click();
  await page.waitForURL(`${origin}/system/`);
  await page.locator(".brand").click();
  await page.waitForURL(`${origin}/`);
  assert.equal(await page.locator(runningSystem).count(), 1);
  assert.equal(await page.locator(".window").count(), windows);
}

async function useTerminal(page: Page) {
  await page.keyboard.press("Alt+Enter");
  await page.locator(focusedTty).waitFor();
  await terminalText(page, "$");
  await type(page, "ls /srv/site");
  await terminalText(page, "templates/");
  await type(page, "cat /var/log/boot.log");
  await terminalText(page, "/usr/lib/runtime/kernel/entry.ts:");
  await terminalText(page, "bytes,");
  await terminalText(page, "Ready");
  await type(page, "verify");
  await terminalText(page, "All match its manifest", 60_000);
  await type(page, "missing-command");
  await terminalText(page, "command not found");
}

async function useEditor(page: Page) {
  await type(page, "open /home/visitor/notes.txt");
  const editor = page.locator(editorText);

  await editor.waitFor();
  assert.equal(await page.locator(cv).isVisible(), false);
  await editor.fill("hello from the editor");
  await page.locator(editorStatus).filter({ hasText: "Not saved" }).waitFor();
  await page.keyboard.press("Control+s");
  await page.locator(editorStatus).filter({ hasText: "Saved" }).waitFor();
}

async function useChanges(page: Page) {
  await page.keyboard.press("Alt+1");
  await page.locator(focusedTty).click();
  await type(page, "open /etc/os.toml");
  const editor = page.locator(editorText);

  await editor.waitFor();
  await editor.fill("changed = true\n");
  await page.keyboard.press("Control+s");
  await page.locator(editorStatus).filter({ hasText: "Saved" }).waitFor();
  await page.keyboard.press("Alt+1");
  await page.locator(focusedTty).click();
  await type(page, "diff");
  await terminalText(page, "+changed = true");
  await terminalText(page, "Left out /home/visitor/notes.txt");
  const download = page.waitForEvent("download");

  await type(page, "export --patch");
  const file = await download;

  assert.ok(file.suggestedFilename().endsWith(".patch"));
  await type(page, "reset");
  await page.locator("dialog").getByRole("button", { name: "Discard changes" }).click();
  await terminalText(page, "Reset to release");
  await type(page, "clear");
  await type(page, "diff");
  await terminalText(page, "No changes since release");
}

async function usePreview(page: Page) {
  await type(page, "build");
  const view = page.locator(previewView);

  await view.waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => document.querySelector(".preview-view")?.getAttribute("src"));
  const address = (await view.getAttribute("src")) ?? "";

  assert.ok(address.startsWith(`${testOrigins.preview}/s/`), address);
  assert.ok(address.endsWith("/1/"), address);
  const frame = page.frameLocator(previewView);

  await frame.locator("h1").waitFor();
  assert.ok(await frame.locator("#enter-system").isHidden());
  const moved = page.waitForEvent("framenavigated", (item) => item.url().endsWith("/1/curious/"));

  await frame.locator("a[data-profile=curious]").click();
  const inside = await moved;

  assert.ok(inside.url().startsWith(`${testOrigins.preview}/s/`), inside.url());
  await frame.locator("h1").waitFor();
  await page.locator(".workspaces button").first().click();
  await page.locator(focusedTty).click();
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

const viewport = {
  width: 1280,
  height: 900,
};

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

async function refusesTamperedBoot(browser: Browser, path: string) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();

  try {
    await tamper(page, path);
    await page.goto(`${origin}/`);
    await page.locator(enterButton).click();
    await page.locator("#boot [data-state=failed]").waitFor();
    await page.locator("#boot button", { hasText: "Retry" }).waitFor();
    assert.equal(await page.locator(".window, .desktop-layer").count(), 0);
    assert.equal(await page.locator("html[data-system]").count(), 0);
    assert.ok(await page.locator(cv).isVisible());
  } finally {
    await context.close();
  }
}

async function refusesTamperedFile(browser: Browser, origin: string) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();

  try {
    await tamper(page, "/_os/etc/os.toml");
    await page.goto(`${origin}/`);
    await enter(page);
    await page.keyboard.press("Alt+Enter");
    await page.locator(focusedTty).waitFor();
    await terminalText(page, "$");
    await type(page, "cat /etc/os.toml");

    try {
      await terminalText(page, "HASH_MISMATCH");
    } catch (error) {
      logger.info(browser.browserType().name(), await page.locator(focusedTty).innerText());
      throw error;
    }
  } finally {
    await context.close();
  }
}

const capturing = new WeakSet<Page>();

async function capture(page: Page, path: string) {
  capturing.add(page);

  try {
    await page.screenshot({ path });
    await page.evaluate(() => document.readyState);
  } finally {
    capturing.delete(page);
  }
}

async function visit(browser: Browser, origin: string) {
  const context = await browser.newContext({
    viewport,
    reducedMotion: "reduce",
  });

  const page = await context.newPage();
  const problems: Array<string> = [];
  const name = browser.browserType().name();

  page.on("pageerror", (error) => {
    problems.push(error.message);
  });

  page.on("console", (message) => {
    const previewPath = `${testOrigins.preview}/s/`;

    const isPreview =
      message.location().url.startsWith(previewPath) || message.text().includes(previewPath);

    const isBlocked = isPreview && message.text().includes("script");

    if (!isBlocked && message.type() === "error" && !capturing.has(page)) {
      problems.push(message.text());
    }
  });

  try {
    await page.goto(`${origin}/`);
    await enter(page);
    await useSiteLinks(page, origin);
    await useTerminal(page);
    await capture(page, `${reports}${name}-system-terminal.png`);
    await accessible(page);
    await useEditor(page);
    await capture(page, `${reports}${name}-system-editor.png`);
    await accessible(page);
    await useChanges(page);
    await usePreview(page);

    await capture(page, `${reports}${name}-system-preview.png`);
    const before = await page.locator(".window").count();

    await page.reload();
    await page.locator(runningSystem).waitFor({ timeout: 30_000 });

    await page.waitForFunction(
      (count) => document.querySelectorAll(".window").length === count,
      before,
    );

    assert.equal(await page.locator(enterButton).isVisible(), false);
    await page.keyboard.press("Alt+1");
    await page.locator(focusedTty).waitFor();
    await terminalText(page, "ls /srv/site");
    await closeWindows(page);
    await exit(page);
    assert.deepEqual(problems, []);

    logger.info(
      name,
      browser.version(),
      "entered, ran commands, edited, closed and exited the system",
    );
  } catch (error) {
    logger.info(
      name,
      [...new Set(problems)].join(", "),
      await page.locator(".desktop-layer, #boot").first().innerText(),
    );

    throw error;
  } finally {
    await context.close();
  }
}

const running = await startOrigins(services.handlers, testOrigins);
const origin = testOrigins.site;

try {
  await forBrowsers(async (browser) => {
    await visit(browser, origin);
    await refusesTamperedBoot(browser, "/_os/index.json");
    await refusesTamperedBoot(browser, "/_runtime.json");
    await refusesTamperedFile(browser, origin);
    logger.info(browser.browserType().name(), "refused a tampered index, runtime plan and file");
  });
} finally {
  await running.close();
}
