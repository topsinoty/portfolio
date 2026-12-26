import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parse } from "smol-toml";
import * as z from "zod/mini";
import type { app as contract } from "@modules/app@1";
import { logger } from "@scripts/core";
import { nodeIO } from "@scripts/pkgm/compile";
import { exampleKinds, examples, exampleWit } from "@scripts/examples";
import { checkPackage, runnable } from "~/lib/runtime/install";
import { decode } from "~/lib/runtime/core";
import { parseMetadata } from "~/lib/runtime/pkgm";

type Step = (message: contract.Message) => Array<contract.Effect>;

const languages = ["rust", "ts", "py"];
const escape = "\u{1B}";
const erase = "\u{7F}";
const bytes = (text: string) => new TextEncoder().encode(text);
const init = (...words: Array<string>): contract.Message => ({
  tag: "init",
  val: { args: words, cwd: "/", env: [] },
});
const stdin = (text: string): contract.Message => ({ tag: "stdin", val: text });
const answer = (id: number, value: contract.Value): contract.Message => ({
  tag: "result",
  val: { id, outcome: { tag: "value", val: value } },
});
const missing = (id: number): contract.Message => ({
  tag: "result",
  val: { id, outcome: { tag: "error", val: "NOT_FOUND" } },
});

const json = (text: string) => answer(1, { tag: "json", val: text });
const key = (name: string): contract.Message => ({
  tag: "input",
  val: {
    tag: "key",
    val: { surface: 7, key: { key: name, ctrl: false, alt: false, meta: false, shift: false } },
  },
});

const scripts: Readonly<Record<string, ReadonlyArray<ReadonlyArray<contract.Message>>>> = {
  cowsay: [[init("hello", "world")], [init(), json('"tea"')], [init(), missing(1)]],
  screen: [
    [
      init(),
      json("7"),
      { tag: "input", val: { tag: "resize", val: { surface: 7, size: { columns: 30, rows: 8 } } } },
      key("a"),
      key("ArrowUp"),
      key("q"),
    ],
  ],
  notes: [
    [init("add", "milk"), answer(1, { tag: "none" }), missing(2), answer(3, { tag: "none" })],
    [
      init("list"),
      answer(1, { tag: "none" }),
      answer(2, { tag: "bytes", val: bytes("milk\neggs\n") }),
    ],
    [
      init(),
      missing(1),
      answer(2, { tag: "bytes", val: bytes("milk\n") }),
      stdin(`tea${erase}a\r`),
      stdin("x"),
      stdin(escape),
    ],
    [
      { tag: "serve", val: { id: 5, interface: "notes@1", method: "latest", args: "{}" } },
      answer(2, { tag: "bytes", val: bytes("milk\ntea\n") }),
    ],
  ],
};

async function allBrought(except?: string): Promise<Array<[string, string]>> {
  const kinds = await exampleKinds();
  const others = kinds.filter((kind) => kind !== except);
  const found = await Promise.all(others.map(async (kind) => exampleWit(kind)));

  return found.flat().map(([name, text]) => [`${name}.wit`, text]);
}

async function instance(kind: string, language: string) {
  const descriptor = parseMetadata(
    "descriptor",
    parse(await readFile(`${examples}/${kind}/package.toml`, "utf8")),
  );
  const wasm = new Uint8Array(await readFile(`${examples}/${kind}/${language}/build/package.wasm`));

  const wit = await exampleWit(kind);
  const io = {
    ...nodeIO,
    interfaces: async (except?: string) => [
      ...(await nodeIO.interfaces(except)),
      ...(await allBrought(except)),
    ],
  };

  await checkPackage({ ...descriptor, wit }, wasm, io);

  const text = decode(runnable(wasm));
  const module: unknown = await import(`data:text/javascript,${encodeURIComponent(text)}`);

  return module;
}

type Running = Readonly<{ step: Step; save: () => Uint8Array }>;

const exported = z.object({
  app: z.object({
    Instance: z.custom<{ create: () => Running; restore: (state: Uint8Array) => Running }>(
      (value) => typeof value === "function" && "create" in value && "restore" in value,
    ),
  }),
});

function steps(module: unknown) {
  return exported.parse(module).app.Instance;
}

const transcripts = new Map<string, ReadonlyArray<unknown>>();

const kinds = await exampleKinds();

for (const kind of kinds) {
  for (const language of languages) {
    const app = steps(await instance(kind, language));
    const runs = (scripts[kind] ?? []).map((messages) => {
      const running = app.create();
      const effects = messages.map((message) => running.step(message));
      const saved = running.save();
      const restored = app.restore(saved).step({ tag: "resize", val: { columns: 30, rows: 8 } });

      return { effects, saved: [...saved], restored };
    });
    const expected = transcripts.get(kind);

    if (expected === undefined) {
      transcripts.set(kind, runs);
    } else {
      assert.deepEqual(runs, expected, `${kind} in ${language} differs from rust`);
    }
  }

  logger.info(kind, "behaves the same in", languages.join(", "));
}

assert.ok(JSON.stringify(transcripts.get("cowsay")).includes("< hello world >"));
assert.ok(JSON.stringify(transcripts.get("cowsay")).includes("< tea >"));
assert.ok(JSON.stringify(transcripts.get("screen")).includes("key: ArrowUp"));
assert.ok(JSON.stringify(transcripts.get("notes")).includes(String.raw`\"tea\"`));
assert.ok(JSON.stringify(transcripts.get("notes")).includes(String.raw`- milk\r\n- tea\r\n> x`));
