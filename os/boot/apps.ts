import * as z from "zod/mini";
import { moduleFile } from "~/boot/schema";
import { decode, encode, sequence, type Link } from "~/usr/lib/runtime/core";
import type { FileSystem } from "~/usr/lib/runtime/filesystem";
import type { Control } from "~/usr/lib/runtime/ports";
import type { Archive, Executable, ModuleFile } from "~/usr/lib/runtime/executable";
import type { Plan } from "~/usr/lib/runtime/types";

const folder = "/usr/share/applications";

export const modules = "/var/lib/pkg/modules";

export const appRecord = z.object({
  id: z.string(),
  version: z.string(),
  command: z.string(),
  uses: z.array(z.string()),
  source: z.object({
    url: z.string(),
    version: z.string(),
  }),
  module: moduleFile,
});

export type AppRecord = z.infer<typeof appRecord>;

export type Installed = Readonly<{
  executable: Executable;
  module: ModuleFile;
}>;

export function createApps(plan: Plan, archive: Archive, fs: () => FileSystem) {
  const records = new Map<string, AppRecord>();
  const paths = new Map<string, Installed>();
  const kernel: { control?: Link<Control> } = {};

  function pathOf(record: AppRecord) {
    return `/usr/local/bin/${record.command}`;
  }

  function binding(record: AppRecord) {
    return {
      name: record.command,
      package: record.id,
      path: pathOf(record),
      usage: record.command,
      description: `${record.id} ${record.version}`,
    };
  }

  function register(record: AppRecord) {
    const path = pathOf(record);
    const entry = archive.adapters["app"];

    if (!entry) {
      throw new Error("This release has no app adapter");
    }

    records.set(record.id, record);

    paths.set(path, {
      module: record.module,
      executable: {
        entry,
        target: record.module.sha256,
      },
    });

    kernel.control?.send(
      "install",
      {
        path,
        name: path,
        package: record.id,
        version: record.version,
        kind: "command",
        policy: plan.app,
        uses: record.uses,
      },
      binding(record),
    );
  }

  async function forget(id: string) {
    const record = records.get(id);

    if (!record) {
      throw new Error(`${id} is not installed`);
    }

    records.delete(id);
    paths.delete(pathOf(record));
    kernel.control?.send("remove", pathOf(record));
    await fs().remove(`${folder}/${id}.json`);
  }

  return {
    installed: (path: string) => paths.get(path),
    list: () => records.values().toArray(),
    commands: () => [...plan.commands, ...records.values().map((record) => binding(record))],
    async add(record: AppRecord) {
      await fs().write(`${folder}/${record.id}.json`, encode(JSON.stringify(record)));
      register(record);
    },
    remove: forget,
    async restore(control: Link<Control>) {
      kernel.control = control;
      const info = await fs().stat(folder);
      const entries = info ? await fs().list(folder) : [];

      await sequence(entries, async ({ name }) => {
        const text = decode(await fs().read(`${folder}/${name}`));

        register(appRecord.parse(JSON.parse(text)));
      });
    },
  };
}
