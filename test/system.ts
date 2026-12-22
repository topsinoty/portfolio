import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { json } from "node:stream/consumers";
import type { Browser, Page } from "playwright";
import { logger } from "~/boot/node/core";
import { sourceSchema } from "~/boot/node/release";
import { localServices, startOrigins } from "~/boot/node/site-worker";
import { buildSite } from "~/boot/node";
import {
  accessible,
  focusedTty,
  forBrowsers,
  terminalText,
  testOrigins,
  type,
  viewport,
} from "./browsers.ts";
import { serveFixture } from "./fixture.ts";
import { refusesTamperedBoot, refusesTamperedFile } from "./tamper.ts";

const reports = "build/reports/";
const enterButton = "#enter-system";
const runningSystem = "html[data-system=running]";
const cv = "#workspace";
const origin = testOrigins.site;

const source = sourceSchema.parse(await json(process.stdin));
const { files } = await buildSite(source, {});

await mkdir(reports, { recursive: true });

async function enter(page: Page) {
  await page.locator(enterButton).click();
  await page.locator(runningSystem).waitFor({ timeout: 30_000 });
  assert.equal(await page.locator(enterButton).isVisible(), false);
}

async function useSiteLinks(page: Page) {
  const navigation = page.getByRole("navigation", { name: "Main" });

  await navigation.getByRole("link", { name: "Projects" }).click();
  await page.waitForURL(`${origin}/projects/`);
  await page.locator(".brand").click();
  await page.waitForURL(`${origin}/`);
  assert.equal(await page.locator(runningSystem).count(), 1);
}

async function useTerminal(page: Page) {
  await page.keyboard.press("Alt+Enter");
  await terminalText(page, "$");
  await type(page, "ls /srv/site");
  await terminalText(page, "templates/");
  await type(page, "cat /var/log/boot.log");
  await terminalText(page, "Ready");
  await type(page, "missing-command");
  await terminalText(page, "command not found");
}

async function useApp(page: Page, fixture: string) {
  await type(page, `pkgm install hello ${fixture}`);
  await terminalText(page, "Install? [y/N]", 30_000);
  await type(page, "y");
  await terminalText(page, "Installed hello 1.0.0");
  await type(page, "hello save");
  await terminalText(page, "saved");
  await page.keyboard.type("q");
  await terminalText(page, "bye");
  await type(page, "open hello from a window");
  await page.locator(".window.focused", { hasText: "hello from a window" }).waitFor();
}

async function useReset(page: Page) {
  await page.keyboard.press("Alt+1");
  await page.locator(focusedTty).click();
  await type(page, "reset");
  await page.locator("dialog").getByRole("button", { name: "Discard changes" }).click();
  await terminalText(page, "Reset to release");
  await type(page, "cat ~/notes/hello.txt");
  await terminalText(page, "does not exist");
  await type(page, "pkgm list");
  await terminalText(page, "hello 1.0.0: hello");
}

function shown(expected: string) {
  const windows = Array.from(document.querySelectorAll<HTMLElement>(".window"), (item) => [
    item.getAttribute("aria-label"),
    item.hidden,
  ]);

  const now = JSON.stringify(windows);

  return (expected === "" || now === expected) && now;
}

async function reload(page: Page) {
  const read = await page.waitForFunction(shown, "");
  const before = await read.jsonValue();

  assert.ok(before);
  await page.reload();
  await page.locator(runningSystem).waitFor({ timeout: 30_000 });
  await page.waitForFunction(shown, before, { timeout: 30_000 });
}

async function exit(page: Page) {
  await page.locator(".exit-system").click();
  await page.locator("html:not([data-system])").waitFor();
  assert.equal(await page.locator(".window").count(), 0);
  assert.ok(await page.locator(cv).isVisible());
}

async function visit(browser: Browser, fixture: string) {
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

  try {
    await page.goto(`${origin}/`);
    await enter(page);
    await useSiteLinks(page);
    await useTerminal(page);
    await accessible(page);
    await useApp(page, fixture);
    await page.screenshot({ path: `${reports}${name}-system-app.png` });
    await accessible(page);
    await useReset(page);
    await reload(page);
    await exit(page);
    assert.deepEqual(problems, []);

    logger.info(
      name,
      browser.version(),
      "ran commands, installed and ran an app, reset, reloaded and exited",
    );
  } catch (error) {
    logger.info(name, problems.join(", "), await page.locator("body").innerText());

    throw error;
  } finally {
    await context.close();
  }
}

const running = await startOrigins(localServices(files).handlers, testOrigins);
const fixture = await serveFixture();

try {
  await forBrowsers(async (browser) => {
    await visit(browser, fixture.source);
    await refusesTamperedBoot(browser, "/_os/index.json");
    await refusesTamperedBoot(browser, "/_runtime.json");
    await refusesTamperedFile(browser);
    logger.info(browser.browserType().name(), "refused a tampered index, runtime plan and file");
  });
} finally {
  await fixture.close();
  await running.close();
}
