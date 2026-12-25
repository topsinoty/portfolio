import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { parse } from "smol-toml";
import { encode } from "~/lib/runtime/core";
import type { Page } from "playwright";
import { exampleKinds, examples } from "@scripts/examples";
import { terminalText, type } from "./browsers.ts";

export const fixtureOrigin = "http://127.0.0.1:4391";

const languages = ["rust", "ts", "py"];

async function released(kind: string, language: string): Promise<Array<[string, Uint8Array]>> {
  const descriptor = parse(await readFile(`${examples}/${kind}/package.toml`, "utf8"));
  const base = `/${kind}/${language}`;
  const release = { ...descriptor, wasm: `${fixtureOrigin}${base}/package.wasm` };

  return [
    [`${base}/release.json`, encode(JSON.stringify(release))],
    [`${base}/package.wasm`, await readFile(`${examples}/${kind}/${language}/build/package.wasm`)],
  ];
}

export async function serveExamples() {
  const kinds = await exampleKinds();
  const pairs = await Promise.all(
    kinds.flatMap((kind) => languages.map(async (language) => released(kind, language))),
  );
  const files = new Map(pairs.flat());

  const server = createServer((request, response) => {
    const body = files.get(request.url ?? "");

    response.writeHead(body ? 200 : 404, { "access-control-allow-origin": "*" });
    response.end(body);
  });

  const { port, hostname } = new URL(fixtureOrigin);

  server.listen(Number(port), hostname);
  await once(server, "listening");

  return {
    source: (kind: string, language: string) => `${fixtureOrigin}/${kind}/${language}/release.json`,
    async close() {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    },
  };
}

export type Examples = Awaited<ReturnType<typeof serveExamples>>;

export async function installExample(page: Page, source: string, id: string, asked?: string) {
  await type(page, `pkgm install ${source}`);
  await terminalText(page, "Install? [y/N]", 60_000);

  if (asked !== undefined) {
    await terminalText(page, asked);
  }

  await type(page, "y");
  await terminalText(page, `Installed ${id} 1.0.0`, 60_000);
}
