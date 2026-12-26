import type { Ports, Plan, Installed } from "~/lib/runtime/types";
import type { Link } from "~/lib/runtime/core";
import { link } from "~/lib/runtime/core/port";
import { service, type Launch } from "~/lib/runtime/kernel";
import { connections } from "~/lib/runtime/streams";
import type { ShellHandle } from "~/lib/runtime/sh";

export const kernelCalls = {
  "process@1.snapshot": (ports: Ports) => ports.kernel().snapshot(),
  "workspace@1.status": (ports: Ports) => ports.files.workspace(),
};

export const sessionCalls = { "session@1.reset": async (ports: Ports) => ports.reset() };

const kernelHandlers = new Map<string, (ports: Ports) => unknown>(
  Object.entries({ ...kernelCalls, ...sessionCalls }),
);

export function createRouter(plan: Plan, ports: Ports) {
  const sessions = new Set<Link<Pick<ShellHandle, "setBindings">>>();
  const { platform } = ports;

  function windowOf(pid: number) {
    return ports
      .kernel()
      .snapshot()
      .processes.find((item) => item.pid === pid)?.window;
  }

  const terminals = connections((pid, window, port) => {
    platform.send("terminal", pid, window, port);
  }, windowOf);

  function connect(item: Installed, process: Launch) {
    const { port1, port2 } = new MessageChannel();

    const channel = link<Pick<ShellHandle, "setBindings">>(port1);

    const { signal } = process;

    if (item.kind === "session" || item.uses?.includes("os@1")) {
      channel.expose({
        commands() {
          sessions.add(channel);

          return plan.commands;
        },
      });
    }

    signal.addEventListener(
      "abort",
      () => {
        sessions.delete(channel);
        channel.close();
      },
      { once: true },
    );

    return port2;
  }

  async function forward(provider: string, key: string, input: unknown) {
    const driver = await ports.driver(provider);

    return driver.remote[key]?.(input);
  }

  const providers = plan.services.map(({ methods, ...spec }) =>
    service(spec, (method, input): unknown => {
      const { provider, name } = spec;

      if (!methods.includes(method)) {
        throw new Error("NOT_FOUND");
      }

      const answer = kernelHandlers.get(`${name}.${method}`);

      if (provider === "kernel" && answer) {
        return answer(ports);
      }

      if (provider === "kernel") {
        throw new Error("UNAVAILABLE");
      }

      return forward(provider, `${name}.${method}`, input);
    }),
  );

  return {
    providers,
    connect,
    streams: terminals.streams.bind(terminals),
    windowStreams: (pid: number) =>
      windowOf(pid) === undefined ? undefined : terminals.streams(pid),
    rebind() {
      for (const session of sessions) {
        session.send("setBindings", plan.commands);
      }
    },
  };
}
