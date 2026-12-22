import { link } from "~/usr/lib/runtime/core/port";
import type { Calls, Events, Handle } from "~/usr/lib/program";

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
