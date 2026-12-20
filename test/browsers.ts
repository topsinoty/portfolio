import { sequence } from "../packages/foundation/src/index.ts";
import { chromium, webkit, type Browser, type BrowserType } from "playwright";

export const engines = [chromium, webkit];

export function launch(engine: BrowserType) {
  const path = process.env["WEBKIT_EXECUTABLE"];

  return engine.launch(engine === webkit && path ? { executablePath: path } : {});
}

export async function forBrowsers(run: (browser: Browser, engine: BrowserType) => Promise<void>) {
  await sequence(engines, async (engine) => {
    const browser = await launch(engine);

    try {
      await run(browser, engine);
    } finally {
      await browser.close();
    }
  });
}
