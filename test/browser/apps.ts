import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import type { Page } from "playwright";
import { address, app, cookies, goModule, typescriptModule } from "./building.ts";
import { entered, withBrowser } from "./support.ts";

const terminal = ".window[data-key=w1]";
const contract = path.resolve("docs/examples/tally/tally.smithy");

async function enterLine(page: Page, key: string, text: string) {
  const field = page.locator(`.window[data-key=${key}] input`);

  await field.waitFor();
  await field.fill(text);
  await field.press("Enter");
}

async function answered(page: Page, line: string, answer: string) {
  await enterLine(page, "w1", line);
  await page.locator(terminal).getByText(answer).waitFor({ timeout: 20_000 });
}

async function install(page: Page, ...names: ReadonlyArray<string>) {
  await page.getByRole("button", { name: "New terminal" }).click();

  for (const name of names) {
    await answered(page, `pkgm install ${address}/${name}.wasm`, `${name} 0.1.0 is installed`);
    await answered(page, `pkgm allow ${name}`, `${name} is ready`);
  }
}

async function note(page: Page, key: string, text: string) {
  await enterLine(page, key, text);
  await page.locator(`.window[data-key=${key}]`).getByText(text).waitFor();
  assert.equal(await page.locator(`.window[data-key=${key}] input`).inputValue(), "");
}

await test("L11 S14 S15 F03 D03: apps made in empty folders in Go and in TypeScript are installed from a link, allowed, used, and still there after a reload", async () => {
  await Promise.all([
    app("notes", "window", async (folder) => goModule(folder, "notes/go")),
    app("scribbles", "window", async (folder) => typescriptModule(folder, "notes/ts/notes.ts")),
  ]);

  await withBrowser(async (browser) => {
    const page = await entered(browser);

    await page.context().addCookies([{ name: "secret", value: "1", url: address }]);
    await install(page, "notes", "scribbles");
    assert.deepEqual(cookies, [undefined, undefined]);
    await enterLine(page, "w1", "notes");
    await note(page, "w2", "from Go");
    await enterLine(page, "w1", "scribbles");
    await note(page, "w3", "from TypeScript");

    await page.reload();
    await page.locator("html[data-system=running]").waitFor({ timeout: 30_000 });
    await page.locator(".window[data-key=w2]").getByText("from Go").waitFor();
    await page.locator(".window[data-key=w3]").getByText("from TypeScript").waitFor();
    await note(page, "w2", "after a reload");
    await note(page, "w3", "also after a reload");
  });
});

await test("C04 F03: a command in Go calls a service in TypeScript through a contract that only the two of them know", async () => {
  await Promise.all([
    app(
      "tally",
      "service",
      async (folder) => typescriptModule(folder, "tally/ts/tally.ts"),
      contract,
      "--serve",
    ),
    app("count", "command", async (folder) => goModule(folder, "tally/go"), contract, "Add"),
  ]);

  await withBrowser(async (browser) => {
    const page = await entered(browser);

    await install(page, "count");
    await answered(page, "count one", "refused MISSING");
    await install(page, "tally");
    await answered(page, "count one two", "total 2");
    await answered(page, "count one two three", "total 5");
  });
});
