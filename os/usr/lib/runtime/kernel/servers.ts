import { decode, sequence } from "~/usr/lib/runtime/core";
import type { FileSystem } from "~/usr/lib/runtime/filesystem";
import type { Kernel, Output } from "~/usr/lib/runtime/kernel/types";
import { pkgm } from "~/usr/lib/runtime/pkgm";
import type { Installed } from "~/usr/lib/runtime/types";

const lockPath = "/etc/packages.lock";

type Choice = Readonly<{ id: string; version: string }>;

export type ServerPorts = Readonly<{
  fs: () => Pick<FileSystem, "read">;
  programs: ReadonlyArray<Installed>;
  kernel: Pick<Kernel, "spawn" | "wait" | "kill" | "log">;
  servers: Map<number, string>;
  output: Output;
  started(name: string): void;
}>;

function keyOf(choice: Choice) {
  return `${choice.id}@${choice.version}`;
}

function releaseOf(item: Installed): Choice {
  return {
    id: item.package,
    version: item.version,
  };
}

export function createServers(ports: ServerPorts) {
  const { kernel } = ports;
  const swappable = ports.programs.filter((item) => item.server && item.provides !== undefined);
  const chosen = new Map<string, string>();
  let syncing: Promise<void> = Promise.resolve();
  let seen = "";

  async function provider(item: Installed): Promise<Choice> {
    const lock = decode(await ports.fs().read(lockPath));

    const found = pkgm(
      {
        provider: {
          lock,
          interface: item.provides ?? "",
        },
      },
      "provider",
    ).provider;

    return found?.entry ?? releaseOf(item);
  }

  function running(name: string) {
    return ports.servers.entries().find(([, server]) => server === name)?.[0];
  }

  async function check() {
    const lock = decode(await ports.fs().read(lockPath));

    if (lock === seen) {
      return;
    }

    seen = lock;

    await sequence(swappable, async (item) => {
      const key = keyOf(await provider(item));
      const previous = chosen.get(item.name);
      const pid = running(item.name);

      chosen.set(item.name, key);

      if (previous === undefined || previous === key || pid === undefined) {
        return;
      }

      kernel.log(`Switching ${item.name} to ${key}`);
      await kernel.kill(pid);
    });
  }

  async function queued(previous: Promise<void>) {
    try {
      await previous;
    } catch {
      await Promise.resolve();
    }

    await check();
  }

  function sync() {
    syncing = queued(syncing);

    return syncing;
  }

  async function isRemoved(id: string) {
    const { pid } = kernel.spawn("pkgm", ["remove", id], {
      stdout: ports.output,
      stderr: ports.output,
    });

    const { code } = await kernel.wait(pid);

    return code === 0;
  }

  async function revert(name: string) {
    const item = swappable.find((entry) => entry.name === name);

    if (!item) {
      return undefined;
    }

    const found = await provider(item);
    const release = keyOf(releaseOf(item));

    if (keyOf(found) === release || !(await isRemoved(found.id))) {
      return undefined;
    }

    chosen.set(name, release);

    return keyOf(found);
  }

  async function begin(name: string) {
    const { pid, ready } = kernel.spawn(name, [], { stderr: ports.output });

    if (!(await ready)) {
      const { reason } = await kernel.wait(pid);

      throw new Error(`Could not start ${name} (${reason})`);
    }

    ports.servers.set(pid, name);
    ports.started(name);
  }

  async function launch(name: string) {
    try {
      await begin(name);
    } catch (error) {
      const reverted = await revert(name);

      if (reverted === undefined) {
        throw error;
      }

      kernel.log(`${name} ${reverted} could not start, so the release's ${name} runs instead`);
      await begin(name);
    }
  }

  return {
    sync,
    launch,
  };
}
