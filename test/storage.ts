import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import type { Browser, Page } from "playwright";
import { encode, sequence } from "~/usr/lib/runtime/core";
import { logger } from "~/boot/node/core";
import { bundle } from "~/boot/node/pkgm/compile";
import { forBrowsers } from "./browsers.ts";

const origin = "http://127.0.0.1:4392";

const html = encode('<title>Opening</title><script type="module" src="/storage.js"></script>');

const files = new Map([
  ["/storage.js", await bundle("test/storage-browser.ts")],
  ["/", html],
  ["/?release=b", html],
]);

const server = createServer((request, response) => {
  const body = files.get(request.url ?? "");
  const type = request.url === "/storage.js" ? "text/javascript" : "text/html";

  response.writeHead(body ? 200 : 404, { "Content-Type": type });
  response.end(body);
});

async function title(page: Page) {
  await page.waitForFunction(() => document.title !== "Opening");

  return page.title();
}

async function verifyEviction(browser: Browser) {
  const page = await browser.newPage();

  try {
    await page.addInitScript(() => {
      localStorage.setItem("topsinoty-workspace-v1", "indexeddb");
    });

    await page.goto(origin);
    const result = await title(page);

    assert.ok(result.includes("Saved workspace is missing"), result);
  } finally {
    await page.close();
  }
}

async function expectTitle(page: Page, start: string) {
  const text = await title(page);

  assert.ok(text.startsWith(start), text);
}

async function shareBetweenTabs(first: Page, backend: string) {
  const second = await first.context().newPage();

  await second.goto(`${origin}/?release=b`);
  await expectTitle(second, `${backend}|locked|a|1|paid in bytes|Another tab`);
  await second.getByText("Save").click();
  await second.waitForFunction(() => document.title === "READ_ONLY");
  await second.getByText("Reset").click();
  await second.waitForFunction(() => document.title === "READ_ONLY");
  await first.close();
  await second.reload();
  await expectTitle(second, `${backend}|writer|a|1|paid in bytes|`);
  await second.getByText("Reset").click();
  await second.waitForFunction(() => document.title === "reset");
  await second.reload();
  await expectTitle(second, `${backend}|writer|b|0||`);
}

async function check(browser: Browser, mode: string) {
  const context = await browser.newContext();

  if (mode !== "native") {
    await context.addInitScript((fallback) => {
      Object.defineProperty(navigator.storage, "getDirectory", { get: () => undefined });

      if (fallback === "memory") {
        Object.defineProperty(globalThis, "indexedDB", { get: () => undefined });
      }
    }, mode);
  }

  try {
    const first = await context.newPage();

    await first.goto(origin);
    const opened = await title(first);
    const [backend = ""] = opened.split("|", 1);
    const expected = mode === "native" ? ["opfs", "indexeddb"] : [mode];

    logger.info(mode, opened);
    assert.ok(expected.includes(backend), opened);
    assert.ok(opened.startsWith(`${backend}|writer|a|0||`), opened);
    await first.getByText("Save").click();
    await first.waitForFunction(() => document.title === "1");

    if (mode !== "memory") {
      await shareBetweenTabs(first, backend);
    }
  } finally {
    await context.close();
  }
}

const { port, hostname } = new URL(origin);

server.listen(Number(port), hostname);
await once(server, "listening");

try {
  await forBrowsers(async (browser) => {
    logger.info(browser.browserType().name(), browser.version());
    await verifyEviction(browser);

    await sequence(["native", "indexeddb", "memory"], async (mode) => check(browser, mode));
  });
} finally {
  server.closeAllConnections();
  server.close();
}
