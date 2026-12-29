import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { parse } from "@bytecodealliance/jco-transpile/wasm-tools";
import * as z from "zod/mini";
import { startKernel } from "~/boot/platform/kernel";
import { pack } from "../../../scripts/build/wasm.ts";
import { nodeHost } from "./host.ts";

const catalog = z.array(z.object({ service: z.string(), version: z.string(), pin: z.string() }));
const services = ["journal", "display", "files", "session", "displaymanager"];
const base = ["journal", "display-server", "fs", "display-manager", "terminal"];
const entries = catalog.parse(
  JSON.parse(await readFile("os/share/contracts/catalog.json", "utf8")),
);
const command = entries.find((entry) => entry.service === "os.program#Program");
export const reset = await readFile("modules/reset/build/artifact.id", "utf8");
const window = z.object({ key: z.string() });
const surface = z.object({ text: z.string() });
const view = z.object({ window, surface: z.nullish(surface) });
const frame = z.object({ views: z.array(view) });
const envelope = z.object({
  kind: z.literal("transfer"),
  body: z.object({ entry: z.literal("os.journal#Record"), payload: z.instanceof(Uint8Array) }),
});

export async function program(name: string, body: string) {
  const image = await parse(`(component
    (core module $m
      (memory (export "memory") 1)
      (func (export "realloc") (param i32 i32 i32 i32) (result i32) (i32.const 1024))
      (func (export "run") (param i32 i32 i32 i32) (result i32) ${body}))
    (core instance $i (instantiate $m))
    (type $run (func (param "arguments" (list string)) (param "program" string) (result s32)))
    (func $run (type $run)
      (canon lift (core func $i "run") (memory (core memory $i "memory")) (realloc (core func $i "realloc"))))
    (instance $program (export "run" (func $run)))
    (export "os:program/program@0.5.0" (instance $program)))`);
  const folder = await mkdtemp(path.join(tmpdir(), `${name}-`));
  const manifest = `name = '${name}'\nversion = '0.1.0'\nimports = []\nexports = ['os.program#Program@0.5.0']\nneeds = []\n\n[limits]\nmemory-bytes = 1048576\nthreads = 2\noutstanding-calls = 2\n`;

  await writeFile(path.join(folder, "image.wasm"), image);
  await writeFile(path.join(folder, "manifest.toml"), manifest);
  await pack(
    path.join(folder, "image.wasm"),
    path.join(folder, "manifest.toml"),
    path.join(folder, "artifact.wasm"),
  );

  return {
    artifact: new Uint8Array(await readFile(path.join(folder, "artifact.wasm"))),
    id: await readFile(path.join(folder, "artifact.id"), "utf8"),
  };
}

export async function boot(
  stored: Map<string, string>,
  extra: Array<string>,
  choice?: string,
  seed?: Uint8Array,
) {
  const roles = entries.filter((entry) =>
    services.some((service) => entry.service.startsWith(`os.${service}#`)),
  );
  const seeds = await Promise.all(
    [...base, ...extra].map(
      async (name) => new Uint8Array(await readFile(`modules/${name}/build/artifact.wasm`)),
    ),
  );
  const host = await nodeHost(stored);
  const image: unknown = await import(
    new URL("../../../modules/boot/build/index.js", import.meta.url).href
  );
  const kernel = await startKernel(host, image);
  const choices = choice && command ? [{ role: command, module: choice }] : [];
  const epoch = await kernel.start({
    profile: "browser-component",
    policy: "desktop",
    roles,
    choices,
    seeds: seed ? [...seeds, seed] : seeds,
  });

  return { host, kernel, epoch };
}

type Machine = Awaited<ReturnType<typeof boot>>;
type Running = Pick<Machine, "kernel">;

export function shown(machine: Machine) {
  const last = machine.host.frames.at(-1) ?? "";

  return frame.parse(JSON.parse(last.slice("Show ".length))).views;
}

export function transcript(machine: Machine, key: string) {
  return shown(machine).find((found) => found.window.key === key)?.surface?.text ?? "";
}

export async function submit(machine: Machine, input: string) {
  const { key } = window.parse(await machine.kernel.deliver("Open", { application: "terminal" }));

  await machine.kernel.deliver("Input", { key, text: input, entered: true });

  return key;
}

export async function settle(machine: Running) {
  const progress = { more: true };

  while (progress.more) {
    const { more } = await machine.kernel.run(50n);

    progress.more = more;
  }
}

export async function run(machine: Machine, input: string) {
  const key = await submit(machine, input);

  await settle(machine);

  return { key, shown: shown(machine), transcript: transcript(machine, key) };
}

export function records(posted: Array<unknown>) {
  return posted
    .map((message) => envelope.safeParse(message))
    .filter((found) => found.success)
    .map((found) => new TextDecoder().decode(found.data.body.payload))
    .filter((payload) => payload.includes('"category":"program"')).length;
}
