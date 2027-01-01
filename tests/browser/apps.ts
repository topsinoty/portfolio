import assert from "node:assert/strict";
import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import type { Page } from "playwright";
import {
  address,
  cookies,
  goModule,
  pack,
  project,
  remoteOf,
  typescriptModule,
} from "./building.ts";
import { entered, withBrowser } from "./support.ts";

const terminal = ".window[data-key=w1]";
const contract = path.resolve("docs/examples/counter-service/counter.smithy");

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

async function shows(page: Page, key: string, text: string, shown: string) {
  await enterLine(page, key, text);
  await page.locator(`.window[data-key=${key}] .surface-text`, { hasText: shown }).waitFor();
  assert.equal(await page.locator(`.window[data-key=${key}] input`).inputValue(), "");
}

await test("S13 S14 S15 F03 D03: apps made in empty folders in Go and in TypeScript are installed from a link, allowed, used, and still there after a reload", async () => {
  const window = async (name: string, build: (folder: string) => Promise<void>) => {
    const made = await project(name, remoteOf("display-server"));

    await made.os("serve", "program");
    await made.os("call", "display", "Draw", "Recall", "Next");
    await build(made.folder);
    await pack(made);
  };

  await Promise.all([
    window("counter", async (folder) => goModule(folder, "counter-window/go")),
    window("clicks", async (folder) => typescriptModule(folder, "counter-window/ts/counter.ts")),
  ]);

  await withBrowser(async (browser) => {
    const page = await entered(browser);

    await page.context().addCookies([{ name: "secret", value: "1", url: address }]);
    await install(page, "counter", "clicks");
    assert.deepEqual(cookies, [undefined, undefined]);
    await enterLine(page, "w1", "counter");
    await shows(page, "w2", "5", "5");
    await enterLine(page, "w1", "clicks");
    await shows(page, "w3", "7", "7");

    await page.reload();
    await page.locator("html[data-system=running]").waitFor({ timeout: 120_000 });
    await page.locator(".window[data-key=w2]").getByText("5", { exact: true }).waitFor();
    await page.locator(".window[data-key=w3]").getByText("7", { exact: true }).waitFor();
    await shows(page, "w2", "2", "7");
    await shows(page, "w3", "x", "x is not a whole number");
  });
});

await test("C04 F03: a command in Go calls a service in TypeScript through a contract that only the two of them know", async () => {
  const service = await project("tally");

  await mkdir(path.join(service.folder, "contracts"));
  await copyFile(contract, path.join(service.folder, "contracts", "counter.smithy"));
  await service.os("sync");
  await typescriptModule(service.folder, "counter-service/counter/ts/counter.ts");
  await pack(service);
  await service.os("publish", "../remote");

  const command = await project("count", [
    "counter",
    path.join(path.dirname(service.folder), "remote"),
  ]);

  await command.os("serve", "program");
  await command.os("call", "counter", "Get", "Set", "Add");
  await goModule(command.folder, "counter-service/count/go");
  await pack(command);

  await withBrowser(async (browser) => {
    const page = await entered(browser);

    await install(page, "count");
    await answered(page, "count add 2", "refused MISSING");
    await install(page, "tally");
    await answered(page, "count add 2", "count: 2");
    await answered(page, "count add 3", "count: 5");
  });
});
