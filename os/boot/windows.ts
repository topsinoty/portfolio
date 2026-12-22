import type { Link, Observed } from "~/usr/lib/runtime/core";
import type { Windows } from "~/boot/display/types";
import type { Desk } from "@packages/wm";
import type { WindowServer } from "~/usr/lib/runtime/ports";

export function remoteWindows(server: Link<WindowServer>, desk: Observed<Desk>): Windows {
  return {
    desk: desk.state,
    subscribe: desk.subscribe,
    send(message) {
      server.send("step", message);
    },
    open: async (program, parameters) => server.call("open", program, parameters),
    exec: async (program, parameters) => server.call("exec", program, parameters),
    key: async (key) => server.call("key", key),
  };
}
