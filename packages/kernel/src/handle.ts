import { link } from "../../foundation/src/index.ts";
import type { Cancel, Handle } from "./types.ts";

interface Events {
  event(id: number, value: unknown): void;
}
interface Calls {
  call: Handle["call"];
  listen(id: number, event: string): void;
  cancel(id: number): void;
}

export function grant(handle: Handle, signal: AbortSignal) {
  const { port1, port2 } = new MessageChannel();
  const channel = link<Events>(port1);
  const subscriptions = new Map<number, Cancel>();

  function revoke() {
    channel.close();
  }

  channel.expose<Calls>({
    call: (method, parameters) => handle.call(method, parameters),
    listen(id, event) {
      subscriptions.set(
        id,
        handle.on(event, (value) => {
          channel.send("event", id, value);
        }),
      );
    },
    cancel(id) {
      subscriptions.get(id)?.();
      subscriptions.delete(id);
    },
  });

  signal.addEventListener("abort", revoke, { once: true });

  channel.signal.addEventListener(
    "abort",
    () => {
      signal.removeEventListener("abort", revoke);
      handle.close();
      subscriptions.clear();
    },
    { once: true },
  );

  if (signal.aborted) {
    revoke();
  }

  return port2;
}

export function capability(port: MessagePort): Handle {
  const channel = link<Calls>(port);
  const listeners = new Map<number, (value: unknown) => void>();
  let lastId = 0;

  channel.expose<Events>({
    event(id, value) {
      listeners.get(id)?.(value);
    },
  });

  return {
    call: (method, parameters) => channel.call("call", method, parameters),
    on(event, listener) {
      lastId += 1;
      const id = lastId;

      listeners.set(id, listener);
      channel.send("listen", id, event);

      return () => {
        listeners.delete(id);
        channel.send("cancel", id);
      };
    },
    close() {
      listeners.clear();
      channel.close();
    },
  };
}
