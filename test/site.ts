import { sequence } from "../packages/core/src/index.ts";
import { logger } from "../packages/core/node/index.ts";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { AxeBuilder } from "@axe-core/playwright";
import type { Browser, Page } from "playwright";
import { folder } from "../os/boot/node/index.ts";
import { staticServer } from "../packages/site-worker/node/index.ts";
import { forBrowsers } from "./browsers.ts";

const site = await folder("dist");
const reports = "build/reports/";

await mkdir(reports, { recursive: true });

const routes = site
  .keys()
  .filter((name) => name.endsWith("/index.html") && !name.startsWith("/releases/"))
  .map((name) => name.slice(0, -"index.html".length))
  .toArray();

const server = staticServer(site);

async function inspectLayout(page: Page) {
  const result = await page.locator("#workspace").evaluate((main) => ({
    overflow: main.scrollWidth - main.clientWidth,
    heading: main.querySelector("h1")?.textContent.trim(),
  }));

  assert.ok(result.heading, page.url());
  assert.ok(result.overflow <= 1, `${page.url()} horizontal overflow ${String(result.overflow)}`);
}

async function accessible(page: Page) {
  const report = await new AxeBuilder({ page }).analyze();

  const violations = report.violations.map((item) => ({
    rule: item.id,
    description: item.help,
    target: item.nodes.slice(0, 4).map((node) => node.target),
  }));

  assert.deepEqual(violations, [], `${page.url()} ${JSON.stringify(violations)}`);
}

async function home(page: Page, shouldShow: boolean, isEnabled: boolean, prefix: string) {
  assert.equal(await page.locator("#enter-system").isVisible(), shouldShow);
  assert.equal(await page.locator("#theme").isVisible(), isEnabled);
  assert.equal(await page.locator("#projects article").count(), 3);
  assert.ok(await page.locator("#timeline").isVisible());
  await page.screenshot({ path: `${reports + prefix}.png` });

  if (!isEnabled) {
    return;
  }

  await accessible(page);
  await page.locator("#theme").click();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  await page.screenshot({ path: `${reports + prefix}-dark.png` });
  await accessible(page);
  await page.locator("#theme").click();
  await page.locator("[data-profile=curious]").click();
  await page.waitForURL("**/curious/");
  assert.equal(await page.locator("[aria-current=page]").getAttribute("data-profile"), "curious");
  await page.goBack();
  await page.waitForURL("**/");
  await page.locator("#projects").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${reports + prefix}-projects.png` });
}

async function visit(browser: Browser, origin: string, width: number, isEnabled: boolean) {
  const context = await browser.newContext({
    viewport: {
      width,
      height: width < 700 ? 844 : 900,
    },
    javaScriptEnabled: isEnabled,
    colorScheme: "light",
    reducedMotion: "reduce",
  });

  try {
    const page = await context.newPage();
    const problems: Array<string> = [];

    const prefix = [browser.browserType().name(), String(width), isEnabled ? "js" : "plain"].join(
      "-",
    );

    page.on("pageerror", (error) => {
      problems.push(error.message);
    });

    page.on("request", (request) => {
      const url = new URL(request.url());

      const isRuntime =
        url.pathname.includes("/packages/") ||
        url.pathname.includes("/_os/") ||
        url.pathname.endsWith("/boot.js");

      const isUnexpectedScript =
        request.resourceType() === "script" && !url.pathname.endsWith("/system-entry.js");

      if (isRuntime || isUnexpectedScript || url.origin !== origin) {
        problems.push(url.href);
      }
    });

    page.on("response", (response) => {
      if (response.status() >= 400) {
        problems.push(response.url());
      }
    });

    await sequence(routes, async (path) => {
      const response = await page.goto(origin + path);

      assert.equal(response?.status(), 200, path);
      await inspectLayout(page);

      if (path === "/") {
        await home(page, width >= 760 && isEnabled, isEnabled, prefix);
      }

      if (
        isEnabled &&
        width === 1280 &&
        [
          "/projects/",
          "/projects/browser-os/",
          "/system/",
          "/dev/",
          "/curious/",
          "/recruiter/",
        ].includes(path)
      ) {
        await accessible(page);
      }
    });

    assert.deepEqual(problems, []);
    logger.info(prefix, browser.version(), routes.length, "pages, no premature OS requests");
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
    await sequence([390, 768, 1280], async (width) => {
      await visit(browser, origin, width, true);
      await visit(browser, origin, width, false);
    });
  });
} finally {
  server.close();
}
