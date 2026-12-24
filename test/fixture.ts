import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { parse } from "smol-toml";
import { encode } from "~/lib/runtime/core";
import type { Page } from "playwright";
import { terminalText, type } from "./browsers.ts";

export const fixtureOrigin = "http://127.0.0.1:4391";

const folder = "test/fixtures/hello-rust";

export async function serveFixture() {
  const descriptor = parse(await readFile(`${folder}/package.toml`, "utf8"));

  const release = encode(
    JSON.stringify({
      ...descriptor,
      wasm: `${fixtureOrigin}/hello.wasm`,
    }),
  );

  const files = new Map([
    ["/release.json", release],
    ["/hello.wasm", await readFile(`${folder}/build/package.wasm`)],
  ]);

  const server = createServer((request, response) => {
    const body = files.get(request.url ?? "");

    response.writeHead(body ? 200 : 404);
    response.end(body);
  });

  const { port, hostname } = new URL(fixtureOrigin);

  server.listen(Number(port), hostname);
  await once(server, "listening");

  return {
    source: `${fixtureOrigin}/release.json`,
    async close() {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    },
  };
}

export async function installHello(page: Page, source: string) {
  await type(page, `pkgm install ${source}`);
  await terminalText(page, "Install? [y/N]", 30_000);
  await terminalText(page, "display@1: A window of its own");
  await type(page, "y");
  await terminalText(page, "Installed hello 1.0.0");
}
