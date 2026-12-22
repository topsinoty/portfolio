import type { Ports, Plan, Installed } from "~/usr/lib/runtime/types";
import type { Link } from "~/usr/lib/runtime/core";
import { link } from "~/usr/lib/runtime/core/port";
import { service, type Launch } from "~/usr/lib/runtime/kernel";
import { connections } from "~/usr/lib/runtime/streams";
import type { ShellHandle } from "~/usr/lib/runtime/sh";
import { processList, stateEntry, stateKey } from "~/usr/lib/runtime/schema";

export function createRouter(plan: Plan, ports: Ports) {
  const sessions = new Set<Link<Pick<ShellHandle, "bind">>>();
  const { platform } = ports;

  const terminals = connections(
    (pid, window, port) => {
      platform.send("terminal", pid, window, port);
    },
    (pid) =>
      processList.parse(ports.kernel().snapshot()).processes.find((item) => item.pid === pid)
        ?.window,
  );

  function connect(item: Installed, process: Launch) {
    const { port1, port2 } = new MessageChannel();

    const channel = link(port1);

    const { driver } = item;
    const { pid, signal } = process;

    if (driver) {
      channel.expose({
        driver() {
          return platform.call("driver", driver, pid);
        },
      });
    }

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

  const kernelServices = new Map<string, (input: unknown) => unknown>([
    ["process@1.snapshot", () => ports.kernel().snapshot()],
    ["workspace@1.status", () => ports.files.workspace()],
    ["release@1.options", () => ports.files.options()],
    ["state@1.read", async (input) => ports.state.read(stateKey.parse(input))],
    [
      "state@1.write",
      async (input) => {
        const { key, value } = stateEntry.parse(input);

        await ports.state.write(key, value);
      },
    ],
  ]);

  const providers = plan.services.map(({ methods, ...spec }) =>
    service(spec, (method, input, client): unknown => {
      const { provider, name } = spec;

      if (!methods.includes(method)) {
        throw new Error("NOT_FOUND");
      }

      const answer = provider === "kernel" ? kernelServices.get(`${name}.${method}`) : undefined;

      if (answer) {
        return answer(input);
      }

      if (!["platform", "kernel"].includes(provider)) {
        throw new Error("UNAVAILABLE");
      }

      return platform.call("invoke", name, method, input, client.pid);
    }),
  );

  return {
    providers,
    connect,
    streams: terminals.streams.bind(terminals),
    rebind() {
      for (const session of sessions) {
        session.send("bind", plan.commands);
      }
    },
  };
}
