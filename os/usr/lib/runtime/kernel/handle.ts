import type { Events, Calls, Cancel, Handle } from "~/usr/lib/runtime/kernel/types";
import { link } from "~/usr/lib/runtime/core/port";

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
