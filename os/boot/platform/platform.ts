import * as z from "zod/mini";
import { type Bundle, type Names, introduced } from "~/boot/platform/codec";
import { type Port, connect } from "~/boot/platform/port";
import type { Settings } from "~/boot/platform/settings";

export interface Domain extends Port {
  terminate(): void;
}

export interface Bounds {
  interruptTicks: bigint;
  limits: { memoryBytes: bigint; outstandingCalls: bigint; threads: bigint };
  maxPayloadBytes: bigint;
  ticksPerSecond: bigint;
  transitionTicks: bigint;
}

export interface Host {
  profile: string;
  kernel: unknown;
  settings: Settings;
  bounds: Bounds;
  bundles: Record<string, Bundle>;
  names: Names;
  facilities: Record<
    string,
    (operation: string, payload: Uint8Array) => Promise<Uint8Array> | Uint8Array
  >;
  transpile(image: Uint8Array): Promise<string>;
  spawn(): Domain;
}

const event = z.object({
  cause: z.enum(["trap", "expired", "exit", "fault"]),
  exitCode: z.optional(z.number()),
});
const received = z.object({
  alias: z.optional(z.string()),
  operation: z.optional(z.string()),
  payload: z.instanceof(Uint8Array),
});

const unknown = { tag: "err", val: { tag: "interrupted", val: { outcome: "unknown" } } };

function rejected(reason: string) {
  return { tag: "err", val: { tag: "rejected", val: { reason } } };
}

async function boxed<T>(work: Promise<T>) {
  return { value: await work };
}

async function attempt(act: () => Promise<unknown>) {
  try {
    return { tag: "ok", val: await act() };
  } catch {
    return rejected("unsupported");
  }
}

function merged<T>(tables: ReadonlyArray<Record<string, T>>) {
  return Object.fromEntries(tables.flatMap((table) => Object.entries(table)));
}

function described(host: Host, bundles: ReadonlyArray<Uint8Array>) {
  const own = bundles.map((data) => introduced.parse(JSON.parse(new TextDecoder().decode(data))));
  const names = [host.names, ...own.map((found) => found.names)];

  return {
    bundles: merged<Bundle>([host.bundles, ...own.map((found) => ({ [found.interface]: found }))]),
    names: {
      operations: merged(names.map(({ operations }) => operations)),
      members: merged(names.map(({ members }) => members)),
    },
  };
}

export function createPlatform(host: Host) {
  const domains = new Map<string, { domain: Domain; send: ReturnType<typeof connect> }>();
  const counter = { next: 0 };

  async function bounded<T>(work: Promise<T>) {
    const expired = Promise.withResolvers<undefined>();
    const timer = setTimeout(() => {
      expired.resolve(undefined);
    }, Number(host.bounds.transitionTicks));

    try {
      return await Promise.race([boxed(work), expired.promise]);
    } finally {
      clearTimeout(timer);
    }
  }

  function stop(id: string) {
    domains.get(id)?.domain.terminate();
    domains.delete(id);

    return Promise.resolve({ tag: "ok", val: undefined });
  }

  async function on<T>(id: string, act: (send: ReturnType<typeof connect>) => Promise<T>) {
    const found = domains.get(id);

    if (!found) {
      return rejected("missing");
    }

    const answered = await bounded(attempt(async () => act(found.send)));

    if (answered) {
      return answered.value;
    }

    await stop(id);

    return rejected("closed");
  }

  return {
    probe: () => ({
      tag: "ok",
      val: {
        profiles: [host.profile],
        facilities: Object.keys(host.facilities),
        bounds: host.bounds,
      },
    }),
    prepare: async (bundles: ReadonlyArray<Uint8Array>, image: Uint8Array, profile: string) => {
      if (profile !== host.profile) {
        return rejected("unsupported");
      }

      return attempt(async () => {
        const glue = await host.transpile(image);
        const domain = host.spawn();
        const send = connect(domain);

        counter.next += 1;
        const id = `domain-${String(counter.next)}`;

        const loaded = await bounded(send("load", { glue, ...described(host, bundles) }));

        if (!loaded) {
          domain.terminate();
          throw new Error("The domain did not load in time");
        }

        domains.set(id, { domain, send });

        return id;
      });
    },
    dispatch: async (budget: bigint, domain: string, thread: string) =>
      on(domain, async (send) => {
        const milliseconds = Number((budget * 1000n) / host.bounds.ticksPerSecond);

        return event.parse(await send("dispatch", { thread, budget: milliseconds }));
      }),
    receive: async (domain: string, thread: string) =>
      on(domain, async (send) => received.parse(await send("receive", { thread }))),
    transfer: async (
      domain: string,
      entry: string | undefined,
      payload: Uint8Array<ArrayBuffer>,
      thread: string,
    ) =>
      on(domain, async (send) =>
        send("transfer", entry === undefined ? { thread, payload } : { thread, entry, payload }),
      ),
    access: async (facility: string, operation: string, payload: Uint8Array) => {
      const serve = host.facilities[facility];

      if (!serve) {
        return rejected("closed");
      }

      try {
        const output = await bounded(Promise.resolve(serve(operation, payload)));

        return output ? { tag: "ok", val: output.value } : unknown;
      } catch {
        return unknown;
      }
    },
    discard: stop,
    now: () => ({ tag: "ok", val: BigInt(Math.floor(performance.timeOrigin + performance.now())) }),
  };
}
