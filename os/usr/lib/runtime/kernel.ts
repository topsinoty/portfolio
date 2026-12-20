import { link, messageOf, sequence, type Link } from "../../../../packages/core/src/index.ts";
import { remoteFiles, type FsStatus } from "../../../../packages/fs/src/index.ts";
import {
  createKernel,
  schedule,
  supervise,
  type Kernel,
  type SystemEvent,
} from "../../../../packages/kernel/src/index.ts";
import type { Plan } from "./types.ts";
import type { Control, Platform } from "./ports.ts";
import { createRouter } from "./router.ts";

function boot(plan: Plan, status: FsStatus, platform: Link<Platform>) {
  const installed = new Map(plan.programs.map((item) => [item.name, item]));
  const servers = new Map<number, string>();
  const log: Array<string> = [];
  let isClosing = false;
  let isReady = false;

  function lookup(name: string) {
    const item = installed.get(name);

    if (!item) {
      throw new Error(`NOT_FOUND: ${name}`);
    }

    return item;
  }

  const router = createRouter(plan, {
    platform,
    kernel: (): Kernel => kernel,
    revision(next) {
      files.update(next);
      hosts.revision(next);
      kernel.log(`Workspace revision ${String(next.revision)}`);
    },
  });

  const files = remoteFiles(() => router.files(), status);

  const hosts = supervise({
    schedule,
    place({ pid, registration }) {
      const { policy } = lookup(registration.name);

      return {
        ...policy,
        key: policy.pool ?? String(pid),
        shared: policy.pool !== undefined,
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

  async function launch(name: string) {
    const { pid, ready } = kernel.spawn(name, [], { stderr: output });

    if (!(await ready)) {
      throw new Error(`Could not start ${name}`);
    }

    servers.set(pid, name);

    if (lookup(name).driver === "display") {
      router.restore();
    }

    platform.send("report", `Started ${name}`);
  }

  async function restart(name: string) {
    try {
      await launch(name);
      kernel.log(`Restarted ${name}`);
    } catch (error) {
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

    router.exited(event.pid);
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

  return {
    snapshot,
    async start() {
      await sequence(
        plan.programs.filter((item) => item.server),
        async ({ name }) => launch(name),
      );

      isReady = true;
    },
    log(lines: ReadonlyArray<string>) {
      log.splice(0, log.length, ...lines);
    },
    async spawn(name: string, parameters: ReadonlyArray<string>) {
      const { pid, ready } = kernel.spawn(name, parameters, { stderr: output });

      if (!(await ready)) {
        throw new Error(`Could not start ${name}`);
      }

      return pid;
    },
    kill: async (pid: number) => kernel.kill(pid),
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
    spawn: (name, parameters) => active().spawn(name, parameters),
    kill: (pid) => active().kill(pid),
    files: () => active().files(),
    shutdown: () => active().shutdown(),
  });
}
