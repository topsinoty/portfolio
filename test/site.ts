import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import type { Browser, Page } from "playwright";
import * as z from "zod/mini";
import { decode } from "~/lib/runtime/core";
import { logger } from "@scripts/core";
import { folder } from "@scripts/index";
import { localServices, startOrigins } from "@scripts/site-worker";
import { accessible, forBrowsers, testOrigins } from "./browsers.ts";
import { releaseFiles, releaseRoot } from "~/lib/runtime/layout";

const site = await folder("dist");
const reports = "build/reports/";
const origin = testOrigins.site;
const pointer = z.object({ releaseId: z.string() });
const built = site.get("/_build.json") ?? new Uint8Array();
const { releaseId } = pointer.parse(JSON.parse(decode(built)));
const release = releaseRoot(releaseId);

const routes = site
  .keys()
  .filter((name) => name.startsWith(`${release}/`) && name.endsWith("/index.html"))
  .map((name) => name.slice(release.length, -"index.html".length))
  .toArray();

const checked = new Set([
  "/projects/",
  "/projects/browser-os/",
  "/system/",
  "/dev/",
  "/curious/",
  "/recruiter/",
]);

await mkdir(reports, { recursive: true });

async function inspectLayout(page: Page) {
  const result = await page
    .locator("#workspace")
    .evaluate((main) => ({
      overflow: main.scrollWidth - main.clientWidth,
      heading: main.querySelector("h1")?.textContent.trim(),
    }));

  assert.ok(result.heading, page.url());
  assert.ok(result.overflow <= 1, `${page.url()} horizontal overflow ${String(result.overflow)}`);
}

async function home(page: Page, shouldShow: boolean, isEnabled: boolean, prefix: string) {
  assert.equal(await page.locator("#enter-system").isVisible(), shouldShow);
  assert.equal(await page.locator("#theme").isVisible(), isEnabled);
  assert.ok(await page.locator("#timeline").isVisible());
  await page.screenshot({ path: `${reports + prefix}.png` });

  if (!isEnabled) {
    return;
  }

  await accessible(page);
  await page.locator("#theme").click();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  await accessible(page);
  await page.locator("#theme").click();
  await page.locator("[data-profile=curious]").first().click();
  await page.waitForURL("**/curious/");
  await page.goBack();
  await page.waitForURL("**/");
}

function watch(page: Page, problems: Array<string>) {
  page.on("pageerror", (error) => {
    problems.push(error.message);
  });

  page.on("request", (request) => {
    const url = new URL(request.url());
    const isRuntime = url.pathname.includes("/_os/") || url.pathname.endsWith(releaseFiles.boot);

    const isScript =
      request.resourceType() === "script" && !url.pathname.endsWith("/system-entry.js");

    if (isRuntime || isScript || url.origin !== origin) {
      problems.push(url.href);
    }
  });

  page.on("response", (response) => {
    if (response.status() >= 400) {
      problems.push(response.url());
    }
  });
}

async function visit(browser: Browser, width: number, isEnabled: boolean) {
  const context = await browser.newContext({
    viewport: { width, height: width < 700 ? 844 : 900 },
    javaScriptEnabled: isEnabled,
    colorScheme: "light",
    reducedMotion: "reduce",
  });

  const prefix = [browser.browserType().name(), String(width), isEnabled ? "js" : "plain"].join(
    "-",
  );

  const problems: Array<string> = [];

  try {
    const page = await context.newPage();

    watch(page, problems);

    for (const path of routes) {
      const response = await page.goto(origin + path);

      assert.equal(response?.status(), 200, path);
      await inspectLayout(page);

      if (path === "/") {
        await home(page, width >= 760 && isEnabled, isEnabled, prefix);
      }

      if (isEnabled && width === 1280 && checked.has(path)) {
        await accessible(page);
      }
    }

    assert.deepEqual(problems, []);
    logger.info(prefix, browser.version(), routes.length, "pages, no early system requests");
  } finally {
    await context.close();
  }
}

const running = await startOrigins(localServices(site).handlers, testOrigins);

try {
  await forBrowsers(async (browser) => {
    await Promise.all(
      [390, 768, 1280].flatMap((width) => [
        visit(browser, width, true),
        visit(browser, width, false),
      ]),
    );
  });
} finally {
  await running.close();
}
