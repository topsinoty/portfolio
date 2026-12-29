import * as z from "zod/mini";

const outcome = z.object({ tag: z.string(), val: z.unknown() });
const operation = z.custom<(...values: ReadonlyArray<unknown>) => unknown>(
  (value) => typeof value === "function",
);
const linked = z.object({ "os:platform/platform": z.record(z.string(), operation) });
const event = z.object({ cause: z.string() });
const trapped = z.object({ operation: z.optional(z.string()), payload: z.instanceof(Uint8Array) });

interface Image {
  profile: string;
  contents: Uint8Array;
  bundles: ReadonlyArray<Uint8Array>;
}

interface Thread {
  process: string;
  state: "suspended" | "ready" | "waiting" | "terminated";
  call?: string;
}

class Refusal extends Error {
  readonly payload: unknown;

  constructor(reason: string) {
    super(reason);
    this.payload = { tag: "rejected", val: { reason } };
  }
}

function encode(value: unknown) {
  return new TextEncoder().encode(JSON.stringify(value));
}

function unsupported() {
  throw new Refusal("unsupported");
}

export function start(imports: unknown) {
  const platform = linked.parse(imports)["os:platform/platform"];
  const images = new Map<string, Image>();
  const domains = new Map<string, string>();
  const threads = new Map<string, Thread>();
  const outcomes = new Map<string, Uint8Array>();
  const state = { epoch: "", next: 0 };

  function fresh(kind: string) {
    state.next += 1;

    return `${state.epoch}/${kind}/${String(state.next)}`;
  }

  async function ask(name: string, ...values: ReadonlyArray<unknown>) {
    const returned = outcome.parse(await platform[name]?.(...values));

    if (returned.tag !== "ok") {
      throw new Refusal("closed");
    }

    return returned.val;
  }

  async function answer(domain: string, thread: string) {
    const asked = trapped.parse(await ask("receive", domain, thread));
    const tick = Number(z.bigint().parse(await ask("now")));
    const reply =
      asked.operation === "Origin"
        ? { ok: { process: "bootloader", tick, roles: [] } }
        : { err: { rejected: { reason: "UNSUPPORTED" } } };

    await ask("transfer", domain, undefined, encode(reply), thread);
  }

  async function step(id: string, thread: Thread) {
    const domain = domains.get(thread.process) ?? "";
    const { cause } = event.parse(await ask("dispatch", 50n, domain, id));

    if (cause === "trap") {
      await answer(domain, id);
    } else if (cause === "exit") {
      thread.state = thread.call === undefined ? "waiting" : "terminated";

      if (thread.call !== undefined) {
        const { payload } = trapped.parse(await ask("receive", domain, id));

        outcomes.set(thread.call, payload);
      }
    }
  }

  const kernel = {
    abandon: unsupported,
    answer: unsupported,
    forward: unsupported,
    retarget: unsupported,
    initialize: (_capacity: unknown, epoch: string) => {
      state.epoch = epoch;
    },
    stage: (image: Image, _limits: unknown, module: string) => {
      images.set(module, image);
    },
    grant: () => fresh("grant"),
    link: () => undefined,
    receive: () => undefined,
    invoke: async (name: string, payload: Uint8Array, provider: string, service: string) => {
      const call = fresh("call");
      const id = fresh("thread");
      const entry = `${service.split("#", 1)[0] ?? ""}#${name}`;

      await ask("transfer", domains.get(provider), entry, payload, id);
      threads.set(id, { process: provider, state: "ready", call });

      return call;
    },
    take: (call: string) => {
      const found = outcomes.get(call);

      outcomes.delete(call);

      return found;
    },
    run: async () => {
      for (const [id, thread] of [...threads].toReversed()) {
        if (thread.state === "ready") {
          await step(id, thread);
        }
      }

      return threads.values().some((thread) => thread.state === "ready");
    },
    halt: (epoch: string) => {
      if (epoch !== state.epoch || domains.size > 0) {
        throw new Refusal("closed");
      }
    },
  };
  const process = {
    suspend: unsupported,
    spawn: async (module: string) => {
      const image = images.get(module);
      const prepared = await ask("prepare", image?.bundles, image?.contents, image?.profile);
      const id = fresh("process");
      const thread = fresh("thread");

      domains.set(id, z.string().parse(prepared));
      threads.set(thread, { process: id, state: "suspended" });

      return { process: id, thread };
    },
    resume: (target: string) => {
      for (const thread of threads.values()) {
        if (thread.process === target) {
          thread.state = "ready";
        }
      }
    },
    inspect: (target: string) => threads.get(target)?.state,
    wait: (target: string) => {
      throw new Refusal(domains.has(target) ? "busy" : "missing");
    },
    kill: async (target: string) => {
      await ask("discard", domains.get(target));
      domains.delete(target);
    },
  };

  return Promise.resolve({ kernel, process });
}
