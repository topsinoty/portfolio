import { expandHome, messageOf, type Link, sequence } from "~/usr/lib/runtime/core";
import { link } from "~/usr/lib/runtime/core/port";
import { remoteFiles, type FsStatus } from "~/usr/lib/runtime/filesystem";
import {
  createKernel,
  defaultHome,
  schedule,
  supervise,
  type Kernel,
  type SpawnOptions,
  type SystemEvent,
} from "~/usr/lib/runtime/kernel";
import type { Plan } from "~/usr/lib/runtime/types";
import type { Control, Platform } from "~/usr/lib/runtime/ports";
import { createRouter } from "~/usr/lib/runtime/router";
import { createStateStore } from "~/usr/lib/runtime/state";
import { createServers } from "~/usr/lib/runtime/kernel/servers";

const statePath = "~/.local/state/system.json";

function boot(plan: Plan, status: FsStatus, platform: Link<Platform>) {
  const installed = new Map(plan.programs.map((item) => [item.name, item]));
  const commands = [...plan.commands];
  const servers = new Map<number, string>();
  const log: Array<string> = [];
  const starting = new Map<number, Promise<boolean>>();
  const state = createStateStore(() => files.fs, expandHome(statePath, defaultHome));
  let isClosing = false;
  let isReady = false;

  function lookup(name: string) {
    const item = installed.get(name);

    if (!item) {
      throw new Error(`NOT_FOUND: ${name}`);
    }

    return item;
  }

  const router = createRouter(
    {
      ...plan,
      commands,
    },
    {
      kernel: (): Kernel => kernel,
      revision(next) {
        files.update(next);
        hosts.revision(next);
        kernel.log(`Workspace revision ${String(next.revision)}`);
      },
      state,
      platform,
    },
  );

  const files = remoteFiles(() => router.files(), status);

  const hosts = supervise({
    schedule,
    place({ pid, registration }) {
      const { policy } = lookup(registration.name);

      return {
        ...policy,
        key: String(pid),
      };
    },
    open(key) {
      platform.send("open", key);

      return {
        ping: () => platform.call("ping", key),
        async start(process) {
          const item = lookup(process.registration.name);
          const services = router.connect(item, process);

          await platform.call("launch", key, process.pid, item.path, process.port, services);
        },
        release(pid) {
          platform.send("release", key, pid);
        },
        terminate() {
          platform.send("terminate", key);
        },
      };
    },
    fault(key, reason) {
      kernel.log(`Host ${key}: ${reason}`);
    },
  });

  const output = {
    write(text: string) {
      platform.send("output", text);
      kernel.log(text.trimEnd());
    },
  };

  const kernel: Kernel = createKernel({
    version: plan.kernel.version,
    bootLog: log,
    fs: files.fs,
    host: hosts.host,
    providers: router.providers,
    programs: plan.programs.map((item) => ({
      ...item,
      system: true,
      ...(item.terminal && { streams: router.streams }),
    })),
  });

  function snapshot() {
    return {
      state: kernel.snapshot(),
      storage: files.fs.status(),
    };
  }

  async function restart(name: string) {
    try {
      await launcher.launch(name);
      kernel.log(`Restarted ${name}`);
    } catch (error) {
      kernel.log(`Could not restart ${name}: ${messageOf(error)}`);

      if (!isClosing) {
        platform.send("failed", messageOf(error));
      }
    }
  }

  function publish(event: SystemEvent) {
    platform.send("changed", event, snapshot());

    if (isClosing || event.kind !== "exited") {
      return;
    }

    const name = servers.get(event.pid);

    if (!name) {
      return;
    }

    servers.delete(event.pid);

    if (isReady) {
      void restart(name);
    } else {
      platform.send("failed", `${name} stopped during boot`);
    }
  }

  const cancel = kernel.subscribe(publish);

  const launcher = createServers({
    kernel,
    servers,
    output,
    started: (name) => {
      platform.send("report", `Started ${name}`);
    },
  });

  return {
    snapshot,
    commands: () => commands,
    async start() {
      await sequence(
        plan.programs.filter((item) => item.server),
        async ({ name }) => launcher.launch(name),
      );

      isReady = true;
    },
    log(lines: ReadonlyArray<string>) {
      log.splice(0, log.length, ...lines);
    },
    files() {
      const { port1, port2 } = new MessageChannel();

      router.files().send("connect", port1);

      return port2;
    },
    async run(name: string, parameters: ReadonlyArray<string>) {
      const { pid } = kernel.spawn(name, parameters, {
        stdout: output,
        stderr: output,
      });

      return kernel.wait(pid);
    },
    spawn(
      name: string,
      parameters: ReadonlyArray<string>,
      options: Pick<SpawnOptions, "cwd" | "window">,
    ) {
      const { pid, ready } = kernel.spawn(name, parameters, options);

      starting.set(pid, ready);

      return pid;
    },
    async ready(pid: number) {
      const ready = starting.get(pid);

      starting.delete(pid);

      return (await ready) ?? false;
    },
    kill: async (pid: number) => kernel.kill(pid),
    readState: async (key: string) => state.read(key),
    writeState: async (key: string, value: unknown) => state.write(key, value),
    async shutdown() {
      isClosing = true;
      cancel();

      try {
        await kernel.shutdown();
      } finally {
        hosts.close();
      }
    },
  };
}

export function start(port: MessagePort, services: MessagePort) {
  const platform = link<Platform>(services);
  const control = link(port);
  let system: ReturnType<typeof boot> | undefined;

  function active() {
    if (!system) {
      throw new Error("NOT_READY");
    }

    return system;
  }

  control.expose<Control>({
    async boot(plan, status) {
      if (system) {
        throw new Error("ALREADY_RUNNING");
      }

      system = boot(plan, status, platform);
      await system.start();
    },
    log(lines) {
      active().log(lines);
    },
    snapshot: () => active().snapshot(),
    run: (name, parameters) => active().run(name, parameters),
    spawn: (name, parameters, options) => active().spawn(name, parameters, options),
    ready: async (pid) => active().ready(pid),
    kill: async (pid) => active().kill(pid),
    home: () => defaultHome,
    readState: async (key) => active().readState(key),
    writeState: async (key, value) => active().writeState(key, value),
    files: () => active().files(),
    commands: () => active().commands(),
    shutdown: () => active().shutdown(),
  });
}
