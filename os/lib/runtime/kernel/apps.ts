import { parse as parseToml } from "smol-toml";
import * as z from "zod/mini";
import { decode, expandHome, messageOf } from "~/lib/runtime/core";
import type { FileSystem } from "~/lib/runtime/filesystem";
import { missing } from "~/lib/runtime/filesystem/missing";
import { modulePath, readApp } from "~/lib/runtime/apps";
import type { os } from "@modules/os@1";
import { watchPolicy } from "~/lib/runtime/policy";
import { brought } from "~/lib/runtime/kernel/serve";
import type { Installed, Plan } from "~/lib/runtime/types";

type Binding = Plan["commands"][number];

const shellSettings = z.object({ env: z.object({ PATH: z.string() }) });

export type AppPorts = Readonly<{
  fs: () => FileSystem;
  layout: os.Layout;
  config: os.LayoutConfig;
  register(program: Installed, binding?: Binding): () => void;
  provide(program: string, definition: ReturnType<typeof brought>[number]): () => void;
  changed(): void;
  log(text: string): void;
}>;

export function createApps(ports: AppPorts) {
  const directory = ports.layout.appsDir;
  const active = new Map<string, Readonly<{ text: string; stop: () => void }>>();
  const queue = { last: Promise.resolve() };

  async function records() {
    const fs = ports.fs();

    if ((await fs.stat(directory)) === missing) {
      return new Map<string, string>();
    }

    const listed = await fs.list(directory);
    const files = listed.filter((item) => item.type === "file" && item.name.endsWith(".json"));

    return new Map(
      await Promise.all(
        files.map(async ({ name }): Promise<[string, string]> => {
          const path = `${directory}/${name}`;

          return [path, decode(await fs.read(path))];
        }),
      ),
    );
  }

  async function commandFolder() {
    const text = decode(await ports.fs().read("/etc/shell.toml"));
    const { env } = shellSettings.parse(parseToml(text));
    const folder = env.PATH.split(":").find((entry) => entry.startsWith("~/"));

    if (folder === undefined) {
      throw new Error("NO_COMMAND_FOLDER: PATH in /etc/shell.toml has no home folder");
    }

    return expandHome(folder, ports.layout.userHome);
  }

  function start(
    path: string,
    text: string,
    commandDirectory: string,
    policyFor: ReturnType<typeof watchPolicy>,
  ) {
    const { entry, granted } = readApp(text);
    const program = (name: string, policy: string): Installed => ({
      ...granted,
      path: modulePath(path),
      name,
      package: entry.id,
      version: entry.version,
      kind: "command",
      policy: policyFor(policy),
      ...(entry.memory !== undefined && { memory: entry.memory }),
    });
    const definitions = brought(entry);
    const serving =
      definitions.length === 0
        ? []
        : [
            ports.register(program(modulePath(path), entry.id)),
            ...definitions.map((definition) => ports.provide(modulePath(path), definition)),
          ];

    const commands = (entry.commands ?? []).map((name) => {
      const command = `${commandDirectory}/${name}`;

      return ports.register(program(command, name), {
        name,
        package: entry.id,
        path: command,
        usage: name,
        description: `${entry.id} ${entry.version}`,
      });
    });
    const stops = [...serving, ...commands];

    active.set(path, {
      text,
      stop() {
        for (const stop of stops) {
          stop();
        }
      },
    });
  }

  async function sync() {
    const wanted = await records();
    const stale = [...active].filter(([path, { text }]) => wanted.get(path) !== text);

    const policyFor = watchPolicy(
      decode(await ports.fs().read("/etc/watchdog.toml")),
      ports.config,
    );

    const commandDirectory = await commandFolder();

    for (const [path, current] of stale) {
      current.stop();
      active.delete(path);
    }

    const fresh = [...wanted].filter(([path]) => !active.has(path));

    for (const [path, text] of fresh) {
      try {
        start(path, text, commandDirectory, policyFor);
      } catch (error) {
        ports.log(`App ${path}: ${messageOf(error)}`);
      }
    }

    if (stale.length + fresh.length > 0) {
      ports.changed();
    }
  }

  return {
    sync() {
      queue.last = (async (previous) => {
        await previous;

        try {
          await sync();
        } catch (error) {
          ports.log(`Apps: ${messageOf(error)}`);
        }
      })(queue.last);

      return queue.last;
    },
  };
}
