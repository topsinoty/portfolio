import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { copyFile, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { transform } from "esbuild";
import * as z from "zod/mini";
import { origin, system } from "./support.ts";

const examples = path.resolve("docs/examples");
const oscli = process.env["OSCLI"] ?? "oscli";
const served = new Map<string, Uint8Array>();
const elsewhere = createServer((request, response) => {
  cookies.push(request.headers.cookie);
  response.writeHead(200, { "access-control-allow-origin": "*" });
  response.end(served.get(request.url ?? ""));
});

export const cookies: Array<string | undefined> = [];

elsewhere.listen(0, "127.0.0.1");
await once(elsewhere, "listening");
elsewhere.unref();

const { port } = z.object({ port: z.number() }).parse(elsewhere.address());

export const address = `http://127.0.0.1:${String(port)}`;

async function run(
  folder: string,
  command: string,
  words: ReadonlyArray<string>,
  {
    answers = "",
    environment = {},
  }: { answers?: string; environment?: Record<string, string> } = {},
) {
  const child = spawn(command, words, {
    cwd: folder,
    env: { ...process.env, GOWORK: "off", ...environment },
    stdio: ["pipe", "ignore", "pipe"],
  });
  const said: Array<string> = [];

  child.stdin.end(answers);
  child.stderr.setEncoding("utf8").on("data", (text: string) => {
    said.push(text);
  });
  await once(child, "close");
  assert.equal(child.exitCode, 0, `${command} ${words.join(" ")}: ${said.join("")}`);
}

export async function goModule(folder: string, example: string) {
  const files = await readdir(`${examples}/${example}`);

  await Promise.all(
    files.map(async (file) => copyFile(`${examples}/${example}/${file}`, path.join(folder, file))),
  );
  await run(folder, "wit-bindgen-go", [
    ..."generate --world module --out bindings --package-root".split(" "),
    `${path.basename(folder)}/bindings`,
    "wit",
  ]);
  await run(
    folder,
    "tinygo",
    "build -target=wasm-unknown -gc=conservative -no-debug -opt=z -o app.wasm .".split(" "),
  );
}

export async function typescriptModule(folder: string, example: string) {
  const { code } = await transform(await readFile(`${examples}/${example}`, "utf8"), {
    loader: "ts",
    format: "esm",
  });

  await writeFile(path.join(folder, "app.js"), code);
  await run(
    folder,
    path.resolve("node_modules/.bin/componentize-qjs"),
    "--wit wit --js app.js -n module --sync --opt-size --stub-wasi -o app.wasm".split(" "),
  );
}

export async function project(name: string, ...remotes: ReadonlyArray<ReadonlyArray<string>>) {
  const parent = await mkdtemp(path.join(tmpdir(), "apps-"));
  const folder = path.join(parent, name);
  const os = `${origin}${system}`.slice(0, -1);
  const environment = { XDG_CONFIG_HOME: parent };
  const oscliIn = async (where: string, words: ReadonlyArray<string>) =>
    run(where, oscli, words, { environment });

  await oscliIn(parent, ["system", os]);

  for (const remote of [["system", os], ...remotes]) {
    await oscliIn(parent, ["remote", "add", ...remote]);
  }

  await run(parent, oscli, ["new"], { answers: `${name}\nn\n\n\n\nn\n`, environment });

  return { folder, os: async (...words: ReadonlyArray<string>) => oscliIn(folder, words) };
}

export async function pack(made: {
  folder: string;
  os: (...words: ReadonlyArray<string>) => Promise<void>;
}) {
  await made.os("pack", "app.wasm");
  served.set(
    `/${path.basename(made.folder)}.wasm`,
    await readFile(path.join(made.folder, "artifact.wasm")),
  );
}
