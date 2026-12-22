import type {
  HostDriver,
  Placement,
  HostPorts,
  Launch,
  Cancel,
} from "~/usr/lib/runtime/kernel/types";
import { type Fault } from "~/usr/lib/runtime/core";
import { watch } from "~/usr/lib/runtime/core/watch";
import { portHost } from "~/usr/lib/runtime/kernel/host";

export function supervise(ports: HostPorts) {
  type Pool = Readonly<{
    driver: HostDriver;
    members: Map<number, Launch>;
    stop: Cancel;
  }>;
  const hosts = new Map<string, Pool>();
  let isClosing = false;

  function remove(key: string, pool: Pool, reason?: Fault) {
    if (hosts.get(key) !== pool) {
      return;
    }

    hosts.delete(key);
    pool.stop();
    pool.driver.terminate();

    if (reason) {
      ports.fault(key, reason);

      for (const member of pool.members.values()) {
        member.fail(reason);
      }
    }

    pool.members.clear();
  }

  function open(policy: Placement): Pool {
    const { key } = policy;
    const driver = ports.open(key);
    const members = new Map<number, Launch>();

    const stop = watch(policy, {
      ping: () => driver.ping(),
      schedule: (callback, delay) => ports.schedule(callback, delay),
      fail(reason) {
        remove(key, pool, reason);
      },
    });

    const pool = {
      driver,
      members,
      stop,
    };

    hosts.set(key, pool);

    return pool;
  }

  const processes = portHost(async (process) => {
    if (isClosing) {
      throw new Error("UNAVAILABLE");
    }

    const policy = ports.place(process);
    const { key, shared } = policy;
    const pool = hosts.get(key) ?? open(policy);
    const { driver, members } = pool;
    const { pid } = process;

    members.set(pid, process);

    function release() {
      if (!members.delete(pid) || hosts.get(key) !== pool) {
        return;
      }

      driver.release(pid);

      if (!shared && members.size === 0) {
        remove(key, pool);
      }
    }

    try {
      await driver.start(process);
      process.signal.throwIfAborted();

      return release;
    } catch (error) {
      release();
      throw error;
    }
  });

  return {
    ...processes,
    close() {
      isClosing = true;

      for (const [key, pool] of hosts) {
        remove(key, pool);
      }
    },
  };
}
