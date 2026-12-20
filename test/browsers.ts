import { chromium, webkit, type BrowserType } from 'playwright';
export const engines = [chromium, webkit];
export function launch(engine: BrowserType) {
  const path = process.env['WEBKIT_EXECUTABLE'];
  return engine.launch(engine === webkit && path ? { executablePath: path } : {});
}
