import type { Link } from "~/lib/runtime/core";
import { installSystemPackages } from "~/lib/runtime/kernel/setup";
import { link } from "~/lib/runtime/core/port";
import {
  createKernel,
  schedule,
  supervise,
  type Kernel,
  type SpawnOptions,
  type SystemEvent,
} from "~/lib/runtime/kernel";
import type { Plan } from "~/lib/runtime/types";
import type { Control, Platform } from "~/lib/runtime/ports";
import { createRouter } from "~/lib/runtime/router";
import { createStateStore } from "~/lib/runtime/state";
import { mountFiles } from "~/lib/runtime/kernel/files";
import { createApps } from "~/lib/runtime/kernel/apps";
import { resolveLayout } from "~/lib/runtime/kernel/client";
import type { Storage } from "~/lib/runtime/storage";
import { driverLinks } from "~/lib/runtime/kernel/drivers";
import { resetWorkspace } from "~/lib/runtime/kernel/reset";
import { provider as served } from "~/lib/runtime/kernel/serve";

async function boot(
  plan: Plan,
  platform: Link<Platform>,
  attach: (log: (line: string) => void) => void,
) {
  const installed = new Map(plan.programs.map((item) => [item.name, item]));
  const commands = [...plan.commands];
  const starting = new Map<number, Promise<boolean>>();
  const storage = link<Storage>(await platform.remote.driver("storage", 1));
  const layout = resolveLayout(plan.layout);
  const driver = driverLinks(platform);

  const files = await mountFiles(storage, layout, (next) => {
    hosts.revision(next);
    void apps.sync();
    kernel.log(`Workspace revision ${String(next.revision)}`);
  });

  const state = createStateStore(() => files.fs, `${layout.stateDir}/system.json`);

  function lookup(name: string) {
    const item = installed.get(name);

    if (!item) {
      throw new Error(`NOT_FOUND: ${name}`);
    }

    return item;
  }

  const router = createRouter(
    { ...plan, commands },
    {
      files,
      state,
      platform,
      driver,
      kernel: (): Kernel => kernel,
      async reset() {
        const display = await driver("display");

        return resetWorkspace({
          release: files.workspace().baseRelease,
          changes: files.changes,
          reset: files.reset,
          choose: async (...parameters) => display.remote["choose"]?.(...parameters),
        });
      },
    },
  );

  const hosts = supervise({
    schedule,
    place({ pid, registration }) {
      const { policy } = lookup(registration.name);

      return { ...policy, key: String(pid) };
    },
    open(key) {
      platform.send("open", key);

      return {
        ping: () => platform.remote.ping(key),
        async start(process) {
          const item = lookup(process.registration.name);
          const services = router.connect(item, process);

          await platform.remote.launch(key, process.pid, item.path, process.port, services);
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
    layout: plan.layout,
    fs: files.fs,
    host: hosts.host,
    journaled: (line) => {
      platform.send("journal", line);
    },
    providers: router.providers,
    programs: plan.programs.map((item) => ({
      ...item,
      system: true,
      ...(item.terminal && { streams: router.streams }),
    })),
  });

  const apps = createApps({
    layout,
    fs: () => files.fs,
    config: plan.layout,
    register(program, binding) {
      installed.set(program.name, program);

      if (binding) {
        commands.push(binding);
      }

      const cancel = kernel.register({
        ...program,
        system: false,
        canSpawn: false,
        canManage: false,
        canChdir: false,
        read: program.read ?? [],
        write: program.write ?? [],
        streams: router.windowStreams,
      });

      return () => {
        cancel();
        installed.delete(program.name);

        if (binding) {
          commands.splice(commands.indexOf(binding), 1);
        }
      };
    },
    provide: (program, definition) => kernel.provide(served(kernel, program, definition)),
    changed: () => {
      router.rebind();
    },
    log: (text) => {
      kernel.log(text);
    },
  });

  attach((line) => {
    kernel.log(line);
  });

  await apps.sync();

  function snapshot() {
    return { state: kernel.snapshot(), storage: files.fs.status() };
  }

  const cancel = kernel.subscribe((event: SystemEvent) => {
    platform.send("changed", event, snapshot());
  });

  return {
    snapshot,
    layout: () => layout,
    commands: () => commands,
    async start() {
      kernel.log(`Kernel up with ${String(plan.programs.length)} programs and storage mounted`);

      if (plan.services.every(({ provider }) => provider !== "display")) {
        return;
      }

      await installSystemPackages(kernel, output);

      const display = await driver("display");

      await display.remote["start"]?.();
      kernel.log("Display started");
    },
    files: () => files.client(),
    async run(name: string, parameters: ReadonlyArray<string>) {
      const { pid } = kernel.spawn(name, parameters, { stdout: output, stderr: output });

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
  const early: Array<string> = [];
  let system: Awaited<ReturnType<typeof boot>> | undefined;
  let write: ((line: string) => void) | undefined;

  function attach(log: (line: string) => void) {
    write = log;

    for (const line of early.splice(0)) {
      log(line);
    }
  }

  function active() {
    if (!system) {
      throw new Error("NOT_READY");
    }

    return system;
  }

  control.expose<Control>({
    async boot(plan) {
      if (system) {
        throw new Error("ALREADY_RUNNING");
      }

      system = await boot(plan, platform, attach);
      await system.start();
    },
    log(lines) {
      for (const line of lines) {
        if (write) {
          write(line);
        } else {
          early.push(line);
        }
      }
    },
    snapshot: () => active().snapshot(),
    run: (name, parameters) => active().run(name, parameters),
    spawn: (name, parameters, options) => active().spawn(name, parameters, options),
    ready: async (pid) => active().ready(pid),
    kill: async (pid) => active().kill(pid),
    layout: () => active().layout(),
    readState: async (key) => active().readState(key),
    writeState: async (key, value) => active().writeState(key, value),
    files: () => active().files(),
    commands: () => active().commands(),
    shutdown: () => active().shutdown(),
  });
}
