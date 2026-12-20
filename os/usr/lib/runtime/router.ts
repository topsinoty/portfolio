import { link, type Link } from "../../../../packages/core/src/index.ts";
import type { FileMethods, FsStatus } from "../../../../packages/fs/src/index.ts";
import { service, type Kernel, type Launch } from "../../../../packages/kernel/src/index.ts";
import type { Plan, Installed } from "./plan.ts";
import type {
  Endpoint,
  Platform,
  WindowSession,
  WindowEvents,
  FilesystemSession,
} from "./ports.ts";
import { connections, type TerminalControl } from "./streams.ts";

type Ports = Readonly<{
  kernel: () => Pick<Kernel, "snapshot" | "setWindow">;
  platform: Link<Platform>;
  revision: (status: FsStatus) => void;
}>;

export function createRouter(plan: Plan, ports: Ports) {
  const endpoints = new Map<string, Link<Endpoint>>();
  const terminals = connections();
  const windows = new Map<number, Link<{ inspect(): unknown }>>();
  const current: { fs?: Link<FileMethods>; wm?: Link<WindowEvents> } = {};
  const { platform } = ports;

  function connect(item: Installed, process: Launch) {
    const { port1, port2 } = new MessageChannel();

    const channel = link<
      Endpoint & FileMethods & TerminalControl & WindowEvents & { inspect(): unknown }
    >(port1);

    const { name, driver } = item;
    const { pid, signal } = process;

    if (driver) {
      channel.expose({ driver: () => platform.call("driver", driver, pid) });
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
        channel.expose({ commands: () => plan.commands });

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
        current.wm = channel;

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

        windows.delete(pid);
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

      if (provider === "kernel") {
        if (name === "process@1" && method === "snapshot") {
          return ports.kernel().snapshot();
        }

        if (name === "session@1" && method === "inspect") {
          return plan.commands;
        }

        throw new Error("NOT_FOUND");
      }

      const server = provider === "platform" ? platform : endpoints.get(provider);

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
    exited(pid: number) {
      current.wm?.send("exited", pid);
    },
    restore() {
      current.wm?.send(
        "restore",
        ports
          .kernel()
          .snapshot()
          .processes.map(({ pid }) => pid),
      );
    },
  };
}
