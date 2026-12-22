import type { Kernel, Output } from "~/usr/lib/runtime/kernel/types";

export type ServerPorts = Readonly<{
  kernel: Pick<Kernel, "spawn" | "wait">;
  servers: Map<number, string>;
  output: Output;
  started(name: string): void;
}>;

export function createServers(ports: ServerPorts) {
  const { kernel } = ports;

  async function launch(name: string) {
    const { pid, ready } = kernel.spawn(name, [], { stderr: ports.output });

    if (!(await ready)) {
      const { reason } = await kernel.wait(pid);

      throw new Error(`Could not start ${name} (${reason})`);
    }

    ports.servers.set(pid, name);
    ports.started(name);
  }

  return { launch };
}
