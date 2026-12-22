import * as z from "zod/mini";
import { decode, messageOf } from "~/usr/lib/runtime/core";
import type { FileSystem } from "~/usr/lib/runtime/filesystem";
import { missing } from "~/usr/lib/runtime/filesystem/missing";
import { program } from "~/usr/lib/runtime/plan";
import { command } from "~/usr/lib/runtime/schema";
import type { Installed, Plan } from "~/usr/lib/runtime/types";

const apps = "/usr/share/applications";

const record = z.object({
  program: z.omit(program, { policy: true }),
  binding: command,
});

type Binding = Plan["commands"][number];

export type AppPorts = Readonly<{
  fs: () => Pick<FileSystem, "list" | "read" | "stat">;
  policy: Plan["app"];
  commands: Array<Binding>;
  register(item: Installed): () => void;
  changed(): void;
  log(text: string): void;
}>;

export function createApps(ports: AppPorts) {
  const active = new Map<string, Readonly<{ text: string; stop: () => void }>>();
  let syncing = Promise.resolve();

  async function read() {
    const fs = ports.fs();

    if ((await fs.stat(apps)) === missing) {
      return [];
    }

    const listed = await fs.list(apps);

    return Promise.all(
      listed
        .filter((entry) => entry.type === "file")
        .map(async ({ name }) => {
          const text = decode(await fs.read(`${apps}/${name}`));

          return {
            text,
            item: record.parse(JSON.parse(text)),
          };
        }),
    );
  }

  function start(text: string, item: z.infer<typeof record>) {
    const unregister = ports.register({
      ...item.program,
      policy: ports.policy,
    });

    ports.commands.push(item.binding);

    active.set(item.program.name, {
      text,
      stop() {
        unregister();
        ports.commands.splice(ports.commands.indexOf(item.binding), 1);
      },
    });
  }

  async function sync() {
    const records = await read();
    const wanted = new Map(records.map((entry) => [entry.item.program.name, entry]));
    const stale = [...active].filter(([name, { text }]) => wanted.get(name)?.text !== text);
    let isChanged = false;

    for (const [name, current] of stale) {
      current.stop();
      active.delete(name);
      isChanged = true;
    }

    const fresh = wanted.values().filter(({ item }) => !active.has(item.program.name));

    for (const { text, item } of fresh) {
      start(text, item);
      isChanged = true;
    }

    if (isChanged) {
      ports.changed();
    }
  }

  return {
    sync() {
      const previous = syncing;

      syncing = (async () => {
        await previous;

        try {
          await sync();
        } catch (error) {
          ports.log(`Apps: ${messageOf(error)}`);
        }
      })();

      return syncing;
    },
  };
}
