import { readFile } from "node:fs/promises";
import { Worker } from "node:worker_threads";
import { contracts } from "~/boot/platform/contracts";
import type { Host } from "~/boot/platform/platform";
import { Policy } from "@contracts/boot";
import { network } from "~/boot/host/network";
import { storage } from "~/boot/host/storage";
import { transpiler } from "~/boot/platform/transpile";

export const bounds = {
  interruptTicks: 50n,
  limits: { memoryBytes: 268_435_456n, outstandingCalls: 64n, threads: 16n },
  maxPayloadBytes: 50_331_648n,
  ticksPerSecond: 1000n,
  transitionTicks: 5000n,
};

async function read(path: string) {
  return new Uint8Array(await readFile(path));
}

export async function nodeHost(
  stored = new Map<string, string>(),
): Promise<
  Host & {
    workers: Array<Worker>;
    replies: Array<unknown>;
    posted: Array<unknown>;
    frames: Array<string>;
    stored: Map<string, string>;
  }
> {
  const glue: unknown = await import(
    new URL("../../../tools/transpile/build/index.js", import.meta.url).href
  );
  const transpile = await transpiler(glue);
  const kernel: unknown = await import(
    new URL("../../../build/modules/kernel/index.js", import.meta.url).href
  );
  const profile = await read("os/etc/profile.toml");
  const approved = Policy.parse(JSON.parse(await readFile("os/etc/policy.json", "utf8")));
  const { releases, ...typed } = await contracts(async (path) =>
    read(`os/share/contracts/${path}`),
  );
  const workers: Array<Worker> = [];
  const replies: Array<unknown> = [];
  const posted: Array<unknown> = [];
  const frames: Array<string> = [];

  return {
    profile: "browser-component",
    kernel,
    settings: { profile, policy: approved, releases },
    bounds,
    ...typed,
    workers,
    replies,
    posted,
    frames,
    stored,
    facilities: {
      "os.network#Network": network(Number(bounds.maxPayloadBytes)),
      "os.storage#Storage": storage({
        get: (key) => stored.get(key),
        put: (key, data) => stored.set(key, data),
        list: () => stored.keys().toArray(),
        delete: (key) => stored.delete(key),
      }),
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
          posted.push(message);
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
