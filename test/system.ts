import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { json } from "node:stream/consumers";
import type { Browser, Page } from "playwright";
import { logger } from "@tools/core";
import { sourceSchema } from "@tools/release";
import { localServices, startOrigins } from "@tools/site-worker";
import { buildSite } from "@tools/index";
import {
  accessible,
  focusedTty,
  forBrowsers,
  terminalText,
  testOrigins,
  type,
  viewport,
} from "./browsers.ts";
import { installHello, serveFixture } from "./fixture.ts";

declare global {
  var showJournal: (text: string) => void;
}

const reports = "build/reports/";
const enterButton = "#enter-system";
const runningSystem = "html[data-system=running]";
const cv = "#workspace";
const journalScreen = "journal-screen";
const origin = testOrigins.site;

const source = sourceSchema.parse(await json(process.stdin));
const { files } = await buildSite(source, {});

await mkdir(reports, { recursive: true });

async function enter(page: Page) {
  await page.locator(enterButton).click();
  await page.locator(runningSystem).waitFor({ timeout: 30_000 });
  assert.equal(await page.locator(enterButton).isVisible(), false);
}

async function watchJournalScreen(page: Page) {
  const screens: Array<string> = [];

  await page.exposeFunction("showJournal", (text: string) => {
    screens.push(text);
  });

  await page.addInitScript((key) => {
    const observer = new MutationObserver((records) => {
      for (const { target } of records) {
        const screen = target.parentElement?.closest(key);

        if (screen?.textContent) {
          globalThis.showJournal(screen.textContent);
        }
      }
    });

    observer.observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }, journalScreen);

  return screens;
}

function streamedJournal(screens: ReadonlyArray<string>) {
  const screen = screens.find((text) => text.includes("Ready")) ?? "";
  const kernel = screen.indexOf("Kernel up with");

  assert.notEqual(kernel, -1, screen);
  assert.ok(kernel < screen.indexOf("Ready"), screen);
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
  await type(page, "missing-command");
  await terminalText(page, "command not found");
}

async function useApp(page: Page, fixture: string) {
  await installHello(page, fixture);
  await type(page, "hello read /var/log/system.log");
  await terminalText(page, "Ready");

  const journal = await page.locator(focusedTty).innerText();

  const order = [
    "/lib/runtime/kernel/entry.ts: ",
    "Read the file index",
    "Kernel up with",
    "Display started",
    "Ready",
  ].map((line) => journal.indexOf(line));

  assert.deepEqual(
    order.toSorted((left, right) => left - right),
    order,
    journal,
  );

  assert.ok(!order.includes(-1), journal);
  await type(page, "hello save");
  await terminalText(page, "saved");
  await page.keyboard.type("q");
  await terminalText(page, "bye");
  await type(page, "open hello from a window");
  await page.locator(".window.focused", { hasText: "hello from a window" }).waitFor();
}

async function useReset(page: Page) {
  await page.locator(".window-tabs").getByRole("button", { name: "sh, workspace 1" }).click();
  await page.locator(focusedTty).click();
  await type(page, "reset");
  await page.locator("dialog").getByRole("button", { name: "Discard changes" }).click();
  await terminalText(page, "Reset to release");
  await type(page, "hello read /home/visitor/notes/hello.txt");
  await terminalText(page, "NOT_FOUND");
  await type(page, "pkgm list");
  await terminalText(page, "hello 1.0.0: hello");
}

function shown(expected: string) {
  const windows = Array.from(
    document.querySelectorAll<HTMLElement>(".window"),
    (item) => `${item.getAttribute("aria-label") ?? ""} ${String(item.hidden)}`,
  );

  const now = JSON.stringify(windows.toSorted((a, b) => a.localeCompare(b)));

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
    const screens = await watchJournalScreen(page);

    await page.goto(`${origin}/`);
    await enter(page);
    streamedJournal(screens);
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
  });
} finally {
  await fixture.close();
  await running.close();
}
