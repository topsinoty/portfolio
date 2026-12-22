import type { Ports, Plan, Installed } from "~/lib/runtime/types";
import type { Link } from "~/lib/runtime/core";
import { link } from "~/lib/runtime/core/port";
import { service, type Launch } from "~/lib/runtime/kernel";
import { connections } from "~/lib/runtime/streams";
import type { ShellHandle } from "~/lib/runtime/sh";
import { processList } from "~/lib/runtime/schema";

export const kernelCalls = {
  "process@1.snapshot": (ports: Ports) => ports.kernel().snapshot(),
  "workspace@1.status": (ports: Ports) => ports.files.workspace(),
  "release@1.options": (ports: Ports) => ports.files.options(),
};

const kernelHandlers = new Map(Object.entries(kernelCalls));

export function createRouter(plan: Plan, ports: Ports) {
  const sessions = new Set<Link<Pick<ShellHandle, "bind">>>();
  const { platform } = ports;

  function windowOf(pid: number) {
    return processList.parse(ports.kernel().snapshot()).processes.find((item) => item.pid === pid)
      ?.window;
  }

  const terminals = connections((pid, window, port) => {
    platform.send("terminal", pid, window, port);
  }, windowOf);

  function connect(item: Installed, process: Launch) {
    const { port1, port2 } = new MessageChannel();

    const channel = link(port1);

    const { signal } = process;

    if (item.kind === "session") {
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

  const providers = plan.services.map(({ methods, ...spec }) =>
    service(spec, (method, input, client): unknown => {
      const { provider, name } = spec;

      if (!methods.includes(method)) {
        throw new Error("NOT_FOUND");
      }

      const answer = kernelHandlers.get(`${name}.${method}`);

      if (provider === "kernel" && answer) {
        return answer(ports);
      }

      if (provider !== "platform") {
        throw new Error("UNAVAILABLE");
      }

      return platform.call("invoke", name, method, input, client.pid);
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
        session.send("bind", plan.commands);
      }
    },
  };
}
