import type { Driver } from "~/boot/types";
import type { Link } from "~/lib/runtime/core";
import { link } from "~/lib/runtime/core/port";
import type { Host, HostMethods } from "~/lib/runtime/executable";

export function createHosts(driver: Driver) {
  type Instance = Readonly<{ link: Link<Host>; stop: () => void }>;
  const active = new Map<string, Instance>();

  function terminate(key: string) {
    const target = active.get(key);

    if (!target) {
      return;
    }

    active.delete(key);
    target.link.close();
    target.stop();
  }

  function lookup(key: string) {
    const item = active.get(key);

    if (!item) {
      throw new Error("HOST_UNAVAILABLE");
    }

    return item.link;
  }

  const methods: HostMethods = {
    open(key: string) {
      const { port1, port2 } = new MessageChannel();
      const channel = link<Host>(port1);

      terminate(key);

      const stop = driver.open(key, port2, () => {
        if (active.get(key)?.link === channel) {
          terminate(key);
        }
      });

      active.set(key, {
        link: channel,
        stop,
      });
    },
    async launch(
      key: string,
      pid: number,
      path: string,
      process: MessagePort,
      services: MessagePort,
    ) {
      const host = lookup(key);
      const image = await driver.load(path);

      await host.call("start", pid, image, process, services);
    },
    ping: (key: string) => lookup(key).call("ping"),
    release(key: string, pid: number) {
      active.get(key)?.link.send("release", pid);
    },
    terminate,
  };

  return {
    methods,
    close() {
      for (const key of active.keys()) {
        terminate(key);
      }
    },
  };
}
