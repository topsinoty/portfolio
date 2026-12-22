import type { Ports, Plan, Installed, TerminalControl } from "~/usr/lib/runtime/types";
import type { Link } from "~/usr/lib/runtime/core";
import { link } from "~/usr/lib/runtime/core/port";
import type { FileMethods } from "~/usr/lib/runtime/filesystem";
import { service, type Launch } from "~/usr/lib/runtime/kernel";
import type {
  Endpoint,
  FileClients,
  WindowSession,
  WindowEvents,
  FilesystemSession,
} from "~/usr/lib/runtime/ports";
import { connections } from "~/usr/lib/runtime/streams";
import type { ShellHandle } from "~/usr/lib/runtime/sh";
import { stateEntry, stateKey } from "~/usr/lib/runtime/schema";

export function createRouter(plan: Plan, ports: Ports) {
  const endpoints = new Map<string, Link<Endpoint>>();
  const terminals = connections();
  const windows = new Map<number, Link<{ inspect(): unknown }>>();
  const sessions = new Set<Link<Pick<ShellHandle, "bind">>>();
  const current: { fs?: Link<FileMethods & FileClients>; wm?: Link<WindowEvents> } = {};
  const { platform } = ports;

  function connect(item: Installed, process: Launch) {
    const { port1, port2 } = new MessageChannel();

    const channel = link<
      Endpoint & FileMethods & FileClients & TerminalControl & WindowEvents & { inspect(): unknown }
    >(port1);

    const { name, driver } = item;
    const { pid, signal } = process;

    if (driver) {
      channel.expose({
        driver() {
          if (driver === "display") {
            current.wm = channel;
          }

          return platform.call("driver", driver, pid);
        },
      });
    }

    if (item.server) {
      endpoints.set(name, channel);
    }

    switch (item.kind) {
      case "window": {
        windows.set(pid, channel);

        break;
      }

      case "session": {
        channel.expose({
          commands() {
            sessions.add(channel);

            return plan.commands;
          },
        });

        break;
      }

      case "command": {
        break;
      }
    }

    switch (driver) {
      case "storage": {
        current.fs = channel;
        channel.expose<Pick<FilesystemSession, "changed">>({ changed: ports.revision });

        break;
      }

      case "terminal": {
        terminals.attach({
          attach(id, port) {
            channel.send("attach", id, port);
          },
          detach(id) {
            channel.send("detach", id);
          },
        });

        break;
      }

      case "display": {
        channel.expose<Pick<WindowSession, "setWindow" | "inspect">>({
          setWindow(id, window) {
            ports.kernel().setWindow(id, String(window));
          },
          async inspect(id) {
            return windows.get(id)?.call("inspect");
          },
        });

        break;
      }

      case undefined: {
        break;
      }

      default: {
        break;
      }
    }

    signal.addEventListener(
      "abort",
      () => {
        if (endpoints.get(name) === channel) {
          endpoints.delete(name);
        }

        if (current.wm === channel) {
          delete current.wm;
        }

        windows.delete(pid);
        sessions.delete(channel);
        channel.close();
      },
      { once: true },
    );

    return port2;
  }

  const kernelServices = new Map<string, (input: unknown) => unknown>([
    ["process@1.snapshot", () => ports.kernel().snapshot()],
    ["session@1.inspect", () => plan.commands],
    [
      "session@1.swappable",
      () => plan.programs.flatMap(({ provides, server }) => (server ? [] : (provides ?? []))),
    ],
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

      const server = ["platform", "kernel"].includes(provider) ? platform : endpoints.get(provider);

      if (!server) {
        throw new Error("UNAVAILABLE");
      }

      return server.call("invoke", name, method, input, client.pid);
    }),
  );

  return {
    providers,
    connect,
    streams: terminals.streams.bind(terminals),
    files() {
      if (!current.fs) {
        throw new Error("UNAVAILABLE");
      }

      return current.fs;
    },
    rebind() {
      for (const session of sessions) {
        session.send("bind", plan.commands);
      }
    },
    exited(pid: number) {
      current.wm?.send("exited", pid);
    },
    moved(pid: number) {
      current.wm?.send("moved", pid);
    },
  };
}
