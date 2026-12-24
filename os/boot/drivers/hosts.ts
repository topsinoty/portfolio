import type { Driver } from "~/boot/types";
import type { Link } from "~/lib/runtime/core";
import { link } from "~/lib/runtime/core/port";
import type { Host, HostMethods } from "~/lib/runtime/executable";

type Instance = Readonly<{ link: Link<Host>; stop: () => void }>;

export class Hosts implements HostMethods {
  readonly #driver: Driver;
  readonly #active = new Map<string, Instance>();

  readonly open = (key: string) => {
    const { port1, port2 } = new MessageChannel();
    const channel = link<Host>(port1);

    this.terminate(key);

    const stop = this.#driver.open(key, port2, () => {
      if (this.#active.get(key)?.link === channel) {
        this.terminate(key);
      }
    });

    this.#active.set(key, {
      link: channel,
      stop,
    });
  };

  readonly launch = async (
    key: string,
    pid: number,
    path: string,
    process: MessagePort,
    services: MessagePort,
  ) => {
    const host = this.#lookup(key);
    const image = await this.#driver.load(path);

    await host.remote.start(pid, image, process, services);
  };

  readonly ping = async (key: string) => this.#lookup(key).remote.ping();

  readonly release = (key: string, pid: number) => {
    this.#active.get(key)?.link.send("release", pid);
  };

  readonly terminate = (key: string) => {
    const target = this.#active.get(key);

    if (!target) {
      return;
    }

    this.#active.delete(key);
    target.link.close();
    target.stop();
  };

  constructor(driver: Driver) {
    this.#driver = driver;
  }

  #lookup(key: string) {
    const item = this.#active.get(key);

    if (!item) {
      throw new Error("HOST_UNAVAILABLE");
    }

    return item.link;
  }

  close() {
    for (const key of this.#active.keys()) {
      this.terminate(key);
    }
  }
}
