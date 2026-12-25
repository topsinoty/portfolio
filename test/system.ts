import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import type { Browser, Page } from "playwright";
import { identity, logger } from "@scripts/core";
import { localServices, startOrigins } from "@scripts/site-worker";
import { buildSite } from "@scripts/index";
import {
  accessible,
  focusedTty,
  forBrowsers,
  terminalText,
  testOrigins,
  type,
  viewport,
} from "./browsers.ts";
import { installExample, serveExamples, systemPackages, type Examples } from "./fixture.ts";

declare global {
  var showJournal: (text: string) => void;
}

const reports = "build/reports/";
const enterButton = "#enter-system";
const runningSystem = "html[data-system=running]";
const cv = "#workspace";
const origin = testOrigins.site;

const source = await identity();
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

  await page.addInitScript(() => {
    const observer = new MutationObserver((records) => {
      for (const { target } of records) {
        const screen = target.parentElement?.closest("journal-screen");

        if (screen?.textContent) {
          globalThis.showJournal(screen.textContent);
        }
      }
    });

    observer.observe(document, { childList: true, subtree: true, characterData: true });
  });

  return screens;
}

function streamedJournal(screens: ReadonlyArray<string>) {
  const screen = screens.find((text) => text.includes("Ready")) ?? "";
  const order = [
    "/lib/runtime/kernel/entry.ts: ",
    "Read the file index",
    "Kernel up with",
    "Installed ",
    "Ready",
  ].map((line) => screen.indexOf(line));

  assert.ok(!order.includes(-1), screen);
  assert.deepEqual(
    order.toSorted((left, right) => left - right),
    order,
    screen,
  );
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
  await type(page, "pkgm lock");
  await terminalText(page, "Kept /var/lib/pkgm/boot.lock", 60_000);
}

async function freshTerminal(page: Page) {
  const tabs = page.locator(".window-tabs li");
  const before = await tabs.count();

  await page.getByRole("button", { name: "Open a terminal" }).click();
  await tabs.nth(before).waitFor();
  await page.locator(focusedTty).click();
  await terminalText(page, "$");
}

async function useCowsay(page: Page, fixture: Examples) {
  for (const language of ["rust", "ts", "py"]) {
    await freshTerminal(page);
    await installExample(page, fixture.source("cowsay", language), "cowsay");
    await type(page, `cowsay hello ${language}`);
    await terminalText(page, `< hello ${language} >`, 30_000);
    await type(page, "pkgm remove cowsay");
    await terminalText(page, "Removed cowsay");
  }
}

async function useApps(page: Page, fixture: Examples) {
  await useCowsay(page, fixture);
  await freshTerminal(page);
  await installExample(
    page,
    fixture.source("screen", "rust"),
    "screen",
    "display@1: A window of its own",
  );
  await type(page, "open screen");
  await page
    .locator('.window.focused[aria-label^="screen"]', { hasText: "q quits" })
    .waitFor({ timeout: 30_000 });
  await page.keyboard.type("a");
  await page.locator('.window.focused[aria-label^="screen"]', { hasText: "key: a" }).waitFor();
  await page.keyboard.type("q");
  await page.locator('.window[aria-label^="screen"]').waitFor({ state: "detached" });
  await freshTerminal(page);
  await installExample(page, fixture.source("notes", "rust"), "notes", "STATE_DIR/notes");
  await type(page, "notes add milk");
  await terminalText(page, "added: milk");
  await type(page, "notes list");
  await terminalText(page, "- milk");
  await type(page, "open notes");
  await page.locator('.window.focused[aria-label^="notes"]', { hasText: "- milk" }).waitFor();
  await page.keyboard.type("tea");
  await page.locator('.window.focused[aria-label^="notes"]', { hasText: "> tea" }).waitFor();
}

async function useReset(page: Page) {
  await page
    .locator(".window-tabs")
    .getByRole("button", { name: "sh, workspace 1" })
    .first()
    .click();
  await page.locator(focusedTty).click();
  await type(page, "reset");
  await terminalText(page, "Nothing to reset");
  await type(page, "notes list");
  await terminalText(page, "- milk");
  await type(page, "pkgm list");
  await terminalText(page, "notes 1.0.0: notes");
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

async function visit(browser: Browser, fixture: Examples) {
  const context = await browser.newContext({ viewport, reducedMotion: "reduce" });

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
    await useApps(page, fixture);
    await page.screenshot({ path: `${reports}${name}-system-app.png` });
    await accessible(page);
    await useReset(page);
    await reload(page);
    await exit(page);
    assert.deepEqual(problems, []);

    logger.info(
      name,
      browser.version(),
      "ran commands, locked packages, ran the examples in Rust, TypeScript and Python, reset, reloaded and exited",
    );
  } catch (error) {
    logger.info(name, problems.join(", "), await page.locator("body").innerText());

    throw error;
  } finally {
    await context.close();
  }
}

const { download, downloads, expected } = await systemPackages();
const running = await startOrigins(localServices(files, download).handlers, testOrigins);
const fixture = await serveExamples();

try {
  await forBrowsers(async (browser) => {
    await visit(browser, fixture);
  });
} finally {
  await fixture.close();
  await running.close();
}

assert.deepEqual(
  downloads.toSorted((left, right) => left.localeCompare(right)),
  [...expected, ...expected].toSorted((left, right) => left.localeCompare(right)),
  "each browser downloads every system package once, and not again after the reload",
);
