import * as z from "zod/mini";
import { contracts } from "~/boot/platform/contracts";
import { startKernel } from "~/boot/platform/kernel";
import type { Domain } from "~/boot/platform/platform";
import { storage } from "~/boot/platform/storage";
import { transpiler } from "~/boot/platform/transpile";
import { browserStore } from "~/boot/host/store";

const tick = z.coerce.bigint();
const role = z.object({ service: z.string(), version: z.string(), pin: z.string() });
const choice = z.object({ role, artifact: z.string() });
const planned = z.object({
  profile: z.string(),
  policy: z.string(),
  roles: z.array(role),
  choices: z.array(choice),
  seeds: z.array(z.string()),
});
const limits = z.object({ memoryBytes: tick, outstandingCalls: tick, threads: tick });
const system = z.object({
  kernel: z.string(),
  bounds: z.object({
    interruptTicks: tick,
    limits,
    maxPayloadBytes: tick,
    ticksPerSecond: tick,
    transitionTicks: tick,
  }),
  plan: planned,
});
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

async function boot() {
  const { bounds, kernel: artifact, plan } = system.parse(JSON.parse(await text("system.json")));
  const image: unknown = await import(here("boot.js").href);
  const chosen: unknown = await import(here(artifact).href);
  const transpile = await transpiler(await import(here("transpile.js").href));
  const profile = await bytes("profile.toml");
  const policy = await bytes("policy.json");
  const { trusted, ...typed } = await contracts(async (path) => bytes(`contracts/${path}`));
  const host = {
    profile: plan.profile,
    kernel: chosen,
    settings: { profile, policy, ...trusted },
    bounds,
    ...typed,
    facilities: {
      "os.storage#Storage": storage(browserStore(plan.profile)),
      "os.presentation#Presentation": present,
    },
    transpile,
    spawn,
  };
  const kernel = await startKernel(host, image);
  const seeds = await Promise.all(plan.seeds.map(async (seed) => bytes(seed)));

  await kernel.start({ ...plan, seeds });
  void pump(kernel, bounds.interruptTicks);

  return kernel;
}

const booted = boot();

async function deliver(data: unknown) {
  const { operation, input } = action.parse(data);

  try {
    const kernel = await booted;

    await kernel.deliver(operation, input);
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
