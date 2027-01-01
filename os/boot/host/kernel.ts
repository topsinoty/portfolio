import { parse } from "smol-toml";
import * as z from "zod/mini";
import { contracts } from "~/boot/platform/contracts";
import { startKernel } from "~/boot/platform/kernel";
import type { Domain } from "~/boot/platform/platform";
import { network } from "~/boot/host/network";
import { storage } from "~/boot/host/storage";
import { transpiler } from "~/boot/platform/transpile";
import { browserStore } from "~/boot/host/store";

const tick = z.coerce.bigint();
const files = z.array(z.string());
const plan = z.object({
  boot: z.string(),
  kernel: z.string(),
  seeds: files,
  init: z.string(),
  arguments: files,
});
const profile = z.object({
  id: z.string(),
  clock: z.object({ "interrupt-ticks": tick, "ticks-per-second": tick, "transition-ticks": tick }),
  limits: z.object({ "memory-bytes": tick, "outstanding-calls": tick, threads: tick }),
  transport: z.object({ "max-payload-bytes": tick }),
});
const displayManager = "os.displaymanager#DisplayManager";
const action = z.object({ operation: z.string(), input: z.record(z.string(), z.unknown()) });

function here(path: string) {
  return new URL(path, import.meta.url);
}

async function fetched(path: string) {
  const response = await fetch(here(path));

  if (!response.ok) {
    throw new Error(`${path}: ${String(response.status)}`);
  }

  return response;
}

async function text(path: string) {
  const response = await fetched(path);

  return response.text();
}

async function bytes(path: string) {
  const response = await fetched(path);

  return new Uint8Array(await response.arrayBuffer());
}

function spawn(): Domain {
  const worker = new Worker(here("domain.js"), { type: "module" });

  return {
    post: (message) => {
      worker.postMessage(message);
    },
    listen: (handler) => {
      worker.addEventListener("message", (event: MessageEvent<unknown>) => {
        handler(event.data);
      });
    },
    terminate: () => {
      worker.terminate();
    },
  };
}

function present(operation: string, payload: Uint8Array) {
  const frame: unknown = JSON.parse(new TextDecoder().decode(payload));

  postMessage({ operation, frame });

  return new TextEncoder().encode(JSON.stringify({ ok: {} }));
}

const pulseMilliseconds = 250;

const waiting = { wake: () => undefined };

async function idle() {
  const woken = Promise.withResolvers<undefined>();
  const timer = setTimeout(woken.resolve, pulseMilliseconds);

  waiting.wake = () => {
    woken.resolve(undefined);
  };
  await woken.promise;
  clearTimeout(timer);
}

async function pump(kernel: Awaited<ReturnType<typeof startKernel>>, budget: bigint) {
  try {
    for (;;) {
      const { more } = await kernel.run(budget);

      if (!more) {
        await idle();
      }
    }
  } catch (error) {
    postMessage({ failed: String(error) });
  }
}

function command(started: z.infer<typeof plan>) {
  return [
    "--epoch",
    `epoch-${crypto.randomUUID()}`,
    "--profile",
    "profile.toml",
    ...started.seeds.flatMap((seed) => ["--seed", `modules/${seed}.wasm`]),
    "--init",
    started.init,
    "--",
    ...started.arguments,
  ];
}

async function boot() {
  const started = plan.parse(JSON.parse(await text("plan.json")));
  const { id, clock, limits, transport } = profile.parse(parse(await text("profile.toml")));
  const bounds = {
    interruptTicks: clock["interrupt-ticks"],
    limits: {
      memoryBytes: limits["memory-bytes"],
      outstandingCalls: limits["outstanding-calls"],
      threads: limits.threads,
    },
    maxPayloadBytes: transport["max-payload-bytes"],
    ticksPerSecond: clock["ticks-per-second"],
    transitionTicks: clock["transition-ticks"],
  };
  const image: unknown = await import(here(`images/${started.boot}.js`).href);
  const chosen: unknown = await import(here(`images/${started.kernel}.js`).href);
  const transpile = await transpiler(await import(here("transpile.js").href));
  const typed = await contracts(bytes);
  const host = {
    profile: id,
    kernel: chosen,
    bounds,
    ...typed,
    facilities: {
      "os.storage#Storage": storage(browserStore(id)),
      "os.network#Network": network(Number(bounds.maxPayloadBytes), here("")),
      "os.presentation#Presentation": present,
    },
    transpile,
    spawn,
  };
  const kernel = await startKernel(host, image);
  const { code, text: told } = await kernel.boot(command(started));

  if (code !== 0) {
    throw new Error(told);
  }

  void pump(kernel, bounds.interruptTicks);

  return kernel;
}

const booted = boot();

async function deliver(data: unknown) {
  const { operation, input } = action.parse(data);

  try {
    const kernel = await booted;

    await kernel.deliver(displayManager, operation, input);
    waiting.wake();
  } catch {
    postMessage({ refused: operation });
  }
}

addEventListener("message", (event: MessageEvent<unknown>) => {
  void deliver(event.data);
});

try {
  await booted;
} catch (error) {
  postMessage({ failed: String(error) });
}
