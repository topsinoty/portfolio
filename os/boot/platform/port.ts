import * as z from "zod/mini";
import { bundle, names } from "~/boot/platform/codec";

export interface Port {
  post(message: unknown): void;
  listen(handler: (message: unknown) => void): void;
}

const thread = z.object({ thread: z.string() });
const messages = {
  load: z.object({ glue: z.string(), bundles: z.record(z.string(), bundle), names }),
  dispatch: z.object({ thread: z.string(), budget: z.number() }),
  receive: thread,
  transfer: z.object({
    thread: z.string(),
    entry: z.optional(z.string()),
    payload: z.instanceof(Uint8Array),
  }),
  interrupt: z.object({}),
};

type Kind = keyof typeof messages;
type Message<K extends Kind> = z.infer<(typeof messages)[K]>;
type Handlers = { [K in Kind]: (message: Message<K>) => unknown };

const envelope = z.object({
  id: z.number(),
  kind: z.enum(["load", "dispatch", "receive", "transfer", "interrupt"]),
  body: z.unknown(),
});
const reply = z.object({ id: z.number(), ok: z.boolean(), value: z.unknown() });

function handle(handlers: Handlers, kind: Kind, body: unknown) {
  switch (kind) {
    case "load": {
      return handlers.load(messages.load.parse(body));
    }
    case "dispatch": {
      return handlers.dispatch(messages.dispatch.parse(body));
    }
    case "receive": {
      return handlers.receive(messages.receive.parse(body));
    }
    case "transfer": {
      return handlers.transfer(messages.transfer.parse(body));
    }
    case "interrupt": {
      return handlers.interrupt(messages.interrupt.parse(body));
    }
  }
}

export function request(port: Port, handlers: Handlers) {
  async function answer(raw: unknown) {
    const { id, kind, body } = envelope.parse(raw);

    try {
      port.post({ id, ok: true, value: await handle(handlers, kind, body) });
    } catch (error) {
      port.post({ id, ok: false, value: String(error) });
    }
  }

  port.listen((raw) => {
    void answer(raw);
  });
}

export function connect(port: Port) {
  const pending = new Map<number, PromiseWithResolvers<unknown>>();
  let next = 0;

  port.listen((raw) => {
    const answer = reply.parse(raw);
    const waiting = pending.get(answer.id);

    pending.delete(answer.id);
    if (answer.ok) {
      waiting?.resolve(answer.value);
    } else {
      waiting?.reject(new Error(String(answer.value)));
    }
  });

  return async <K extends Kind>(kind: K, body: Message<K>) => {
    const waiting = Promise.withResolvers<unknown>();

    next += 1;
    pending.set(next, waiting);
    port.post({ id: next, kind, body });

    return waiting.promise;
  };
}
