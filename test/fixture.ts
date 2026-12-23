import { once } from "node:events";
import { createServer } from "node:http";
import { encode, sha256 } from "~/lib/runtime/core";
import type { Page } from "playwright";
import { pack } from "~/lib/runtime/packages";
import { terminalText, type } from "./browsers.ts";

export const fixtureOrigin = "http://127.0.0.1:4391";

const manifest = `id = 'hello'
version = '1.0.0'
format = 'js-module'
entry = 'index.js'
provides = ['app@1']
requires = []
commands = ['hello']
read = ['~', '/share/doc', '/var/log']
write = ['~/notes']
uses = ['display@1']
`;

const entry = `const write = (text) => ({ write: { text } });
const note = { id: 1, op: "write", path: "/home/visitor/notes/hello.txt", value: "kept" };

export function create() {
  return {
    step(message) {
      if (message === "stop") return [{ exit: { code: 0 } }];
      if (message.init) {
        const [mode, path] = message.init.args;
        if (mode === "read") return [{ fs: { id: 2, op: "read", path } }];
        const said = [write("hello " + message.init.args.join(" ") + "\\r\\n")];
        const folder = { id: 0, op: "mkdir", path: "/home/visitor/notes" };
        return mode === "save" ? [...said, { fs: folder }, { fs: note }] : said;
      }
      if (message.result && message.result.id === 2) {
        const text = message.result.error ?? new TextDecoder().decode(message.result.value);
        return [write(text + "\\r\\n"), { exit: { code: 0 } }];
      }
      if (message.result) return message.result.id === 1 ? [write((message.result.error ?? "saved") + "\\r\\n")] : [];
      if (message.stdin && message.stdin.data.includes("q")) return [write("bye\\r\\n"), { exit: { code: 0 } }];
      return [];
    },
  };
}

export const restore = create;
`;

export async function serveFixture() {
  const archive = pack(
    new Map([
      ["package.toml", encode(manifest)],
      ["index.js", encode(entry)],
    ]),
  );

  const release = encode(
    JSON.stringify({
      id: "hello",
      version: "1.0.0",
      url: `${fixtureOrigin}/hello.zip`,
      size: archive.byteLength,
      sha256: await sha256(archive),
    }),
  );

  const files = new Map([
    ["/latest/release.json", release],
    ["/hello.zip", archive],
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
    source: fixtureOrigin,
    async close() {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    },
  };
}

export async function installHello(page: Page, source: string) {
  await type(page, `pkgm install hello ${source}`);
  await terminalText(page, "Install? [y/N]", 30_000);
  await terminalText(page, "display@1: A window of its own");
  await type(page, "y");
  await terminalText(page, "Installed hello 1.0.0");
}
