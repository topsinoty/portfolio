import { readFile } from "node:fs/promises";
import { Worker } from "node:worker_threads";
import * as z from "zod/mini";
import { type Bundle, bundle, names } from "~/boot/platform/codec";
import type { Host } from "~/boot/platform/platform";
import { storage } from "./storage.ts";

const catalog = z.array(z.object({ interface: z.string() }));
const transpiler = z.object({
  start: z.custom<(imports: unknown) => Promise<unknown>>((value) => typeof value === "function"),
});
const exported = z.object({
  transpile: z.custom<(image: Uint8Array) => Promise<string>>(
    (value) => typeof value === "function",
  ),
});

export const bounds = {
  interruptTicks: 50n,
  limits: { memoryBytes: 268_435_456n, outstandingCalls: 64n, threads: 16n },
  maxPayloadBytes: 50_331_648n,
  ticksPerSecond: 1000n,
  transitionTicks: 5000n,
};

async function bundles() {
  const entries = catalog.parse(
    JSON.parse(await readFile("os/share/contracts/catalog.json", "utf8")),
  );
  const loaded = entries.map(async (entry) => {
    const name = entry.interface.split("/", 2)[1] ?? "";
    const text = await readFile(`os/share/contracts/bundles/${name}.json`, "utf8");

    const pair: [string, Bundle] = [entry.interface, bundle.parse(JSON.parse(text))];

    return pair;
  });

  return Object.fromEntries(await Promise.all(loaded));
}

export async function nodeHost(
  stored = new Map<string, string>(),
): Promise<
  Host & {
    workers: Array<Worker>;
    replies: Array<unknown>;
    frames: Array<string>;
    stored: Map<string, string>;
  }
> {
  const glue: unknown = await import(
    new URL("../../../modules/transpile/build/index.js", import.meta.url).href
  );
  const module = transpiler.parse(glue);
  const { transpile } = exported.parse(await module.start({}));
  const workers: Array<Worker> = [];
  const replies: Array<unknown> = [];
  const frames: Array<string> = [];

  return {
    profile: "browser-component",
    bounds,
    bundles: await bundles(),
    names: names.parse(JSON.parse(await readFile("os/share/contracts/names.json", "utf8"))),
    workers,
    replies,
    frames,
    stored,
    facilities: {
      "os.storage#Storage": storage(stored),
      "os.presentation#Presentation": (operation, payload) => {
        frames.push(`${operation} ${new TextDecoder().decode(payload)}`);

        return new TextEncoder().encode(JSON.stringify({ ok: {} }));
      },
    },
    transpile,
    spawn: () => {
      const worker = new Worker(new URL("domain.ts", import.meta.url), {
        execArgv: ["--import", "./config/modules.ts"],
      });

      workers.push(worker);
      worker.on("message", (message) => {
        replies.push(message);
      });

      return {
        post: (message) => {
          worker.postMessage(message);
        },
        listen: (handler) => {
          worker.on("message", handler);
        },
        terminate: () => {
          void worker.terminate();
        },
      };
    },
  };
}
