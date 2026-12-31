import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  componentEmbed,
  componentNew,
  parse as text,
} from "@bytecodealliance/jco-transpile/wasm-tools";
import { parse } from "smol-toml";
import * as z from "zod/mini";
import { startKernel } from "~/boot/platform/kernel";
import { pack } from "../../../scripts/build/wasm.ts";
import { nodeHost } from "./host.ts";

const plan = z
  .object({ seeds: z.array(z.string()), init: z.string(), arguments: z.array(z.string()) })
  .parse(parse(await readFile("os/etc/plan.toml", "utf8")));
const bootloader: unknown = await import(
  new URL("../../../modules/boot/build/index.js", import.meta.url).href
);
const window = z.object({ key: z.string() });
const surface = z.object({ text: z.string() });
const view = z.object({ window, surface: z.nullish(surface) });
const frame = z.object({ views: z.array(view) });
const envelope = z.object({
  kind: z.literal("transfer"),
  body: z.object({ entry: z.literal("os.journal#Record"), payload: z.instanceof(Uint8Array) }),
});

export async function component(core: string) {
  const binary = await text(core);

  return componentNew(
    await componentEmbed({
      binary,
      witPath: path.resolve("os/share/contracts/wit"),
      world: "module:worlds/reset",
    }),
  );
}

export async function program(name: string, body: string) {
  const image = await component(`(module
    (memory (export "memory") 1)
    (func (export "cabi_realloc") (param i32 i32 i32 i32) (result i32) (i32.const 1024))
    (func (export "os:program/program@0.7.0#run") (param i32 i32) (result i32) ${body}))`);
  const folder = await mkdtemp(path.join(tmpdir(), `${name}-`));
  const manifest = `name = '${name}'\nversion = '0.1.0'\nimports = []\nexports = ['os.program#Program@0.7.0']\nneeds = []\n\n[limits]\nmemory-bytes = 1048576\nthreads = 2\noutstanding-calls = 2\n`;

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

function address(contents: Uint8Array) {
  return `data:application/wasm;base64,${contents.toBase64()}`;
}

async function built(name: string) {
  const contents = await readFile(`build/modules/${name}/artifact.wasm`);

  return address(new Uint8Array(contents));
}

export async function boot(stored: Map<string, string>, programs: ReadonlyArray<Uint8Array> = []) {
  const settings = await readFile("os/share/profile.toml");
  const seeds = await Promise.all(plan.seeds.map(async (name) => ["--seed", await built(name)]));
  const installs = programs.map((artifact) => [
    "--run",
    `pkgm install --allow ${address(artifact)}`,
  ]);
  const resumed = plan.arguments.indexOf("pkgm resume") + 1;
  const planned = await Promise.all(
    plan.arguments.map(async (argument) => {
      const words = await Promise.all(
        argument
          .split(" ")
          .map(async (word) =>
            word.startsWith("modules/") ? built(path.basename(word, ".wasm")) : word,
          ),
      );

      return words.join(" ");
    }),
  );
  const host = await nodeHost(stored);
  const kernel = await startKernel(host, bootloader);
  const epoch = `epoch-${crypto.randomUUID()}`;

  await kernel.boot([
    "--epoch",
    epoch,
    "--profile",
    `data:text/plain;base64,${new Uint8Array(settings).toBase64()}`,
    ...seeds.flat(),
    "--init",
    plan.init,
    "--",
    ...planned.slice(0, resumed),
    ...installs.flat(),
    ...planned.slice(resumed),
  ]);
  const machine = {
    host,
    kernel,
    epoch,
    deliver: async (operation: string, input: Record<string, unknown>) =>
      kernel.deliver("os.displaymanager#DisplayManager", operation, input),
    halt: async () => kernel.halt(epoch),
  };

  await settle(machine);

  return machine;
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

export async function open(machine: Machine) {
  const before = new Set(shown(machine).map((found) => found.window.key));
  const opened = () => shown(machine).find((found) => !before.has(found.window.key))?.window.key;

  await machine.deliver("Open", { application: "terminal" });

  while (opened() === undefined) {
    await machine.kernel.run(50n);
  }

  return opened() ?? "";
}

export async function submit(machine: Machine, input: string) {
  const key = await open(machine);

  await machine.deliver("Input", { key, text: input, entered: true });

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

export function records(posted: Array<unknown>, about = '"category":"program"') {
  return posted
    .map((message) => envelope.safeParse(message))
    .filter((found) => found.success)
    .map((found) => new TextDecoder().decode(found.data.body.payload))
    .filter((payload) => payload.includes(about)).length;
}
