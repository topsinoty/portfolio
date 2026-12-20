import { sequence, encode } from "../packages/core/src/index.ts";
import { logger } from "../packages/core/node/index.ts";
import assert from "node:assert/strict";
import { once } from "node:events";
import type { Browser, Page } from "playwright";
import { bundle } from "../packages/pkgm/node/index.ts";
import { staticServer } from "../packages/site-worker/node/index.ts";
import { forBrowsers } from "./browsers.ts";

const server = staticServer(
  new Map([
    ["/storage.js", await bundle("test/storage-browser.ts")],
    [
      "/index.html",
      encode('<title>Opening</title><script type="module" src="/storage.js"></script>'),
    ],
  ]),
);

async function title(page: Page): Promise<string> {
  await page.waitForFunction(() => document.title !== "Opening");

  return page.title();
}

async function verifyEviction(browser: Browser, origin: string) {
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

async function check(browser: Browser, origin: string, mode: string) {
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

    logger.info(mode, opened);
    const [backend] = opened.split("|", 1);

    assert.ok(
      backend && (mode === "native" ? ["opfs", "indexeddb"].includes(backend) : backend === mode),
    );

    assert.ok(opened.startsWith(`${backend}|writer|a|0||`));
    await first.getByText("Save").click();
    await first.waitForFunction(() => document.title === "1");

    if (mode === "memory") {
      assert.ok(opened.includes("Export"));

      return;
    }

    const second = await context.newPage();
    const next = `${origin}/?release=b`;

    await second.goto(next);
    const locked = await title(second);

    assert.ok(locked.startsWith(`${backend}|locked|a|1|paid in bytes|Another tab`));
    await second.getByText("Save").click();
    await second.waitForFunction(() => document.title === "READ_ONLY");
    await second.getByText("Reset").click();
    await second.waitForFunction(() => document.title === "READ_ONLY");
    await first.close();
    await second.reload();
    const writable = await title(second);

    assert.ok(writable.startsWith(`${backend}|writer|a|1|paid in bytes|`));
    await second.getByText("Reset").click();
    await second.waitForFunction(() => document.title === "reset");
    await second.reload();
    const fresh = await title(second);

    assert.ok(fresh.startsWith(`${backend}|writer|b|0||`));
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

  await forBrowsers(async (browser, engine) => {
    logger.info(engine.name(), browser.version());
    await verifyEviction(browser, origin);
    await sequence(["native", "indexeddb", "memory"], (mode) => check(browser, origin, mode));
  });
} finally {
  server.close();
}
