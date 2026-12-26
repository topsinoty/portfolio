import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { parse } from "smol-toml";
import { encode } from "~/lib/runtime/core";
import { parseMetadata } from "~/lib/runtime/pkgm";
import { bootInstalls } from "~/lib/runtime/installed";
import type { Page } from "playwright";
import { exampleKinds, examples, exampleWit } from "@scripts/examples";
import { terminalText, type } from "./browsers.ts";

export const fixtureOrigin = "http://127.0.0.1:4391";

export async function systemPackages() {
  const lock = parseMetadata(
    "lock",
    JSON.parse(await readFile("os/var/lib/pkgm/boot.lock", "utf8")),
  );
  const packages = parseMetadata("packages", parse(await readFile("os/etc/packages.toml", "utf8")));
  const installs = new Map(bootInstalls(lock, packages).map(({ url, id }) => [url, id]));
  const downloads: Array<string> = [];

  async function download(address: string) {
    const id = installs.get(address);

    if (id === undefined) {
      return fetch(address);
    }

    downloads.push(id);

    return new Response(await readFile(`node_modules/@packages/${id}/component.wasm`));
  }

  return { download, downloads, expected: installs.values().toArray() };
}

const languages = ["rust", "ts", "py"];

async function interfaceFiles(kind: string, base: string) {
  const wit = await exampleWit(kind);

  return wit.map(([name, text]): [string, Uint8Array] => [`${base}/wit/${name}.wit`, encode(text)]);
}

async function released(kind: string, language: string): Promise<Array<[string, Uint8Array]>> {
  const descriptor = await readFile(`${examples}/${kind}/package.toml`, "utf8");
  const base = `/${kind}/${language}`;

  return [
    [`${base}/package.toml`, encode(`${descriptor}wasm = 'package.wasm'\n`)],
    [`${base}/package.wasm`, await readFile(`${examples}/${kind}/${language}/build/package.wasm`)],
    ...(await interfaceFiles(kind, base)),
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
    source: (kind: string, language: string) => `${fixtureOrigin}/${kind}/${language}/package.toml`,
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
