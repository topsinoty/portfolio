import { watch, type Fault, type Pulse, type WatchPolicy } from "../../foundation/src/index.ts";
import { portHost, type Launch } from "./host.ts";
import type { Cancel, Schedule } from "./types.ts";

export interface HostDriver {
  start(process: Launch): Promise<void>;
  release(pid: number): void;
  ping(): Promise<Pulse>;
  terminate(): void;
}

type Placement = WatchPolicy &
  Readonly<{
    key: string;
    shared: boolean;
  }>;

type HostPorts = Readonly<{
  place(process: Launch): Placement;
  open(key: string): HostDriver;
  schedule: Schedule;
  fault(key: string, reason: Fault): void;
}>;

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
