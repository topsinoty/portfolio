import { listeners, type Link, type Observed } from "~/usr/lib/runtime/core";
import type { Windows } from "~/boot/display/types";
import type { Desk, Message } from "@packages/wm";
import type { WindowServer } from "~/usr/lib/runtime/ports";

export type WindowLink = Readonly<{ server: Link<WindowServer>; desk: Observed<Desk> }>;

interface Live {
  link: WindowLink;
  area?: Message;
}

function windowsOf(live: Live, changed: ReturnType<typeof listeners<[]>>): Windows {
  return {
    desk: () => live.link.desk.state(),
    subscribe: changed.add,
    send(message) {
      if (typeof message === "object" && "resize" in message) {
        live.area = message;
      }

      live.link.server.send("step", message);
    },
    open: async (program, parameters) => live.link.server.call("open", program, parameters),
    exec: async (program, parameters) => live.link.server.call("exec", program, parameters),
    key: async (key) => live.link.server.call("key", key),
  };
}

export function remoteWindows() {
  const changed = listeners<[]>();
  const first = Promise.withResolvers<Windows>();
  let live: Live | undefined;

  return {
    attach: (link: WindowLink) => {
      link.desk.subscribe(changed.emit);

      if (live) {
        live.link = link;

        if (live.area) {
          link.server.send("step", live.area);
        }
      } else {
        live = { link };
        first.resolve(windowsOf(live, changed));
      }

      changed.emit();
    },
    ready: async () => first.promise,
  };
}
