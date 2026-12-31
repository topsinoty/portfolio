import { once } from "node:events";
import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import paths from "node:path";
import { type Browser, type Page, chromium } from "playwright";
import * as z from "zod/mini";

export const system = "/assets/system/";

const types: Record<string, string> = {
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
  ".woff2": "font/woff2",
  ".xml": "application/xml",
};

async function file(pathname: string) {
  const path = paths.join("dist", paths.normalize(decodeURIComponent(pathname)));
  const found = await stat(path);

  return found.isDirectory() ? paths.join(path, "index.html") : path;
}

const server = createServer((request, response) => {
  void (async () => {
    try {
      const path = await file(new URL(request.url ?? "/", "http://127.0.0.1").pathname);
      const body = await readFile(path);

      response.writeHead(200, { "content-type": types[paths.extname(path)] ?? "" });
      response.end(body);
    } catch {
      response.writeHead(404);
      response.end();
    }
  })();
});

await stat(`dist${system}system.json`);
server.listen(0, "127.0.0.1");
await once(server, "listening");
server.unref();

const { port } = z.object({ port: z.number() }).parse(server.address());

export const origin = `http://127.0.0.1:${String(port)}`;

export async function withBrowser(run: (browser: Browser) => Promise<void>) {
  const browser = await chromium.launch();

  try {
    await run(browser);
  } finally {
    await browser.close();
  }
}

export async function enter(page: Page) {
  await page.goto(`${origin}/`);
  await page.locator("#enter-system").click();
  await page.locator("html[data-system=running]").waitFor({ timeout: 120_000 });
}

export async function entered(browser: Browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  await enter(page);

  return page;
}

export async function desktop(page: Page) {
  const shown = await page.locator(".window").evaluateAll((sections) =>
    sections.map((section) => {
      const input = section.querySelector("input");

      return {
        key: section instanceof HTMLElement ? section.dataset["key"] : undefined,
        style: section.getAttribute("style"),
        hidden: section.hasAttribute("hidden"),
        focused: section.classList.contains("focused"),
        label: section.getAttribute("aria-label"),
        input: input?.value,
        prompt: input?.getAttribute("aria-label"),
      };
    }),
  );

  return shown.toSorted((left, right) => String(left.key).localeCompare(String(right.key)));
}
