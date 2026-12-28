import * as z from "zod/mini";
import type { Model } from "~/boot/platform/codec";
import {
  type Outcome,
  decodeArguments,
  decodeOutcome,
  encodeArguments,
  encodeOutcome,
  invalid,
  operations,
  script,
} from "~/boot/platform/calls";
import { type Port, request } from "~/boot/platform/port";

type Callable = (...values: ReadonlyArray<unknown>) => Promise<unknown>;
interface Event {
  cause: "trap" | "expired" | "exit" | "fault";
  exitCode?: number;
}

const callable = z.custom<Callable>((value) => typeof value === "function");
const root = z.record(z.string(), z.record(z.string(), callable));
const glue = z.object({
  start: z.custom<(imports: unknown, pause: () => Promise<void> | undefined) => Promise<unknown>>(
    (value) => typeof value === "function",
  ),
});
const variant = z.object({ payload: z.object({ tag: z.string(), val: z.unknown() }) });

interface Thread {
  entry?: string;
  payload?: Uint8Array;
  started: boolean;
  trap?: { alias: string; id: string; payload: Uint8Array };
  answer?: Uint8Array;
  resume?: (outcome: Outcome) => void;
  proceed?: (value: undefined) => void;
  result?: Uint8Array;
}

const hopMilliseconds = 10;

async function settle(event: Promise<Event>, done: (event: Event) => void) {
  done(await event);
}

export function serveDomain(port: Port) {
  type Root = Record<string, Record<string, Callable>>;
  const threads = new Map<string, Thread>();
  const models = new Map<string, Model>();
  const state: {
    root: Root;
    settle: (event: Event) => void;
    current: string;
    stray: boolean;
    deadline: number;
    hop: number;
    interrupted: boolean;
  } = {
    root: {},
    settle: () => undefined,
    current: "",
    stray: false,
    deadline: 0,
    hop: 0,
    interrupted: false,
  };
  const loaded = Promise.withResolvers<z.infer<typeof glue>["start"]>();

  async function expire() {
    const thread = threads.get(state.current);
    if (!thread) {
      return;
    }

    const resumed = Promise.withResolvers<undefined>();

    thread.proceed = resumed.resolve;
    state.settle({ cause: "expired" });
    await resumed.promise;
  }

  async function hop() {
    const turned = Promise.withResolvers<undefined>();

    setTimeout(turned.resolve, 0);
    await turned.promise;
    state.hop = performance.now() + hopMilliseconds;

    if (state.interrupted) {
      await expire();
    }
  }

  function pause() {
    const now = performance.now();

    if (now >= state.deadline) {
      return expire();
    }

    return now < state.hop ? undefined : hop();
  }

  function trap(alias: string, model: Model, id: string) {
    return async (...values: ReadonlyArray<unknown>) => {
      const thread = threads.get(state.current);
      const answered = Promise.withResolvers<Outcome>();
      const payload = encodeArguments(model, id, values);

      state.stray ||= !thread;

      if (thread) {
        thread.trap = { alias, id, payload };
        thread.resume = answered.resolve;
      }

      state.settle({ cause: "trap" });

      return answered.promise;
    };
  }

  function imports() {
    return Object.fromEntries(
      [...models].map(([alias, model]) => {
        const methods = operations(model).map((id) => {
          const method: [string, Callable] = [script(model, id), trap(alias, model, id)];

          return method;
        });
        const entry: [string, Record<string, Callable>] = [
          alias.split("@", 1)[0] ?? alias,
          Object.fromEntries(methods),
        ];

        return entry;
      }),
    );
  }

  function decoded(model: Model, id: string, payload: Uint8Array | undefined) {
    try {
      return decodeArguments(model, id, payload ?? new Uint8Array());
    } catch {
      return undefined;
    }
  }

  async function enter(thread: Thread): Promise<Event> {
    const id = thread.entry ?? "";
    const owner = [...models].find(([, model]) => Object.hasOwn(model.shapes, id));
    const [alias, found] = owner ?? ["", undefined];
    const method = found ? state.root[alias]?.[script(found, id)] : undefined;
    const model = found ?? models.values().next().value;

    if (!model) {
      return { cause: "fault" };
    }

    const values = found && method ? decoded(found, id, thread.payload) : undefined;

    if (!found || !method || !values) {
      thread.result = invalid(model, id);

      return { cause: "exit", exitCode: 0 };
    }

    try {
      thread.result = encodeOutcome(found, id, { tag: "ok", val: await method(...values) });
    } catch (error) {
      const failure = variant.safeParse(error);

      if (!failure.success) {
        return { cause: "fault" };
      }

      thread.result = encodeOutcome(found, id, { tag: "err", val: failure.data.payload });
    }

    return { cause: "exit", exitCode: 0 };
  }

  async function begin(thread: Thread): Promise<Event> {
    if (thread.entry !== undefined) {
      return enter(thread);
    }

    try {
      const start = await loaded.promise;

      state.root = root.parse(await start(imports(), pause));

      return { cause: "exit", exitCode: 0 };
    } catch {
      return { cause: "fault" };
    }
  }

  async function dispatch(id: string, budget: number): Promise<Event> {
    if (state.stray) {
      return { cause: "fault" };
    }

    const thread = threads.get(id) ?? { started: false };
    const event = Promise.withResolvers<Event>();

    threads.set(id, thread);
    state.current = id;
    state.settle = event.resolve;
    state.deadline = performance.now() + budget;
    state.hop = performance.now() + hopMilliseconds;
    state.interrupted = false;

    if (!thread.started) {
      thread.started = true;
      void settle(begin(thread), (done) => {
        state.settle(done);
      });
    } else if (thread.resume && thread.answer) {
      const found = models.get(thread.trap?.alias ?? "");

      if (found) {
        thread.resume(decodeOutcome(found, thread.trap?.id ?? "", thread.answer));
      }

      delete thread.answer;
      delete thread.trap;
    } else if (thread.proceed) {
      const proceed = thread.proceed;

      delete thread.proceed;
      proceed(undefined);
    }

    return event.promise;
  }

  request(port, {
    load: async (message) => {
      const source = `data:text/javascript;base64,${new TextEncoder().encode(message.glue).toBase64()}`;

      for (const [alias, found] of Object.entries(message.bundles)) {
        models.set(alias, { shapes: found.shapes, names: message.names });
      }

      loaded.resolve(glue.parse(await import(source)).start);
    },
    dispatch: async (message) => dispatch(message.thread, message.budget),
    receive: (message) => {
      const thread = threads.get(message.thread);
      const trapped = thread?.trap;

      if (thread && trapped) {
        return {
          alias: trapped.alias,
          operation: trapped.id.split("#", 2)[1],
          payload: trapped.payload,
        };
      }

      return { payload: thread?.result ?? new Uint8Array() };
    },
    interrupt: () => {
      state.interrupted = true;
    },
    transfer: (message) => {
      const thread = threads.get(message.thread);

      if (message.entry !== undefined) {
        threads.set(message.thread, {
          entry: message.entry,
          payload: message.payload,
          started: false,
        });
      } else if (thread) {
        thread.answer = message.payload;
      }
    },
  });
}
