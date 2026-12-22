import * as z from "zod/mini";
import { createCommand, UsageError } from "~/usr/lib/command";
import type { Edit } from "~/usr/lib/runtime/filesystem";
import { bindings } from "~/usr/lib/command/schema";
import type { Invocation } from "~/usr/lib/command/types";
import { invoke } from "~/usr/lib/program";
import { decode, encode } from "~/usr/lib/runtime/core";
import { parseMetadata, sourceAddress, type Source } from "~/usr/lib/runtime/pkgm";
import {
  fetchPackage,
  installChanges,
  uninstallChanges,
  type PackageIO,
} from "~/usr/lib/runtime/packages";

const lockPath = "/etc/packages.lock";

const downloaded = z.object({
  status: z.int(),
  body: z.instanceof(Uint8Array),
});

type Changes = ReturnType<typeof uninstallChanges>;

async function readLock({ context }: Invocation) {
  const text = decode(await context.fs.read(lockPath));

  return {
    text,
    lock: parseMetadata("lock", JSON.parse(text)),
  };
}

async function apply({ context }: Invocation, changes: Changes, archive?: Uint8Array) {
  const revision = context.fs.status().revision;

  const written = changes.write.map(([path, text]): Edit => ({
    path,
    type: "write",
    value: encode(text),
  }));

  const archives = changes.archives.flatMap((path): Array<Edit> =>
    archive
      ? [
          {
            path,
            type: "write",
            value: archive,
          },
        ]
      : [],
  );

  const removed = changes.remove.map((path): Edit => ({
    type: "remove",
    path,
  }));

  await context.fs.commit(revision, [...written, ...archives, ...removed]);
}

async function install(input: Invocation, id: string, source: Source) {
  const { context } = input;

  const io: PackageIO = {
    async download(url) {
      const { status, body } = downloaded.parse(
        await invoke(context, "packages@1", "download", { url }),
      );

      return new Response(body, { status });
    },
    definition: async (name) => decode(await context.fs.read(`/usr/share/interfaces/${name}.toml`)),
  };

  const address = sourceAddress(source);

  if (address === undefined) {
    throw new Error(`${id}: no release address`);
  }

  const { entry, archive } = await fetchPackage(id, source, address, io);
  const { text } = await readLock(input);

  const reserved = bindings
    .parse(await invoke(context, "session@1", "inspect"))
    .filter((binding) => binding.package !== id)
    .map((binding) => binding.name);

  await apply(input, installChanges(text, entry, source, reserved), archive);
  input.print(`Installed ${id} ${entry.version}. Type ${entry.commands[0] ?? id} to run it.`);
}

async function update(input: Invocation, id: string) {
  const { lock } = await readLock(input);
  const source = lock.apps.find((app) => app.package.startsWith(`${id}@`))?.source;

  if (!source) {
    throw new Error(`${id} is not installed`);
  }

  await install(input, id, source);
}

async function remove(input: Invocation, id: string) {
  const { text } = await readLock(input);

  await apply(input, uninstallChanges(text, id));
  input.print(`Removed ${id}`);
}

async function list(input: Invocation) {
  const { lock } = await readLock(input);

  for (const app of lock.apps) {
    input.print(`${app.package}  ${app.command}`);
  }

  if (lock.apps.length === 0) {
    input.print("Nothing installed");
  }
}

export const { spec, run } = createCommand(
  {
    grants: {
      write: ["/var/lib/pkg", "/usr/share/applications", lockPath],
      uses: ["packages@1", "session@1"],
    },
    name: "pkgm",
    usage: "pkgm install <id> <url> [version] | update <id> | remove <id> | list",
    description: "Manage this installation",
    count: [1, 4],
    subcommands: {
      install: "Install an app from its release address",
      update: "Install the latest release of an app",
      remove: "Remove an installed app",
      list: "List installed apps",
    },
  },
  async (input) => {
    const [action, id = "", url = "", version = "latest"] = input.parameters;

    if (action === "install" && url) {
      return install(
        input,
        id,
        version === "latest"
          ? url
          : {
              url,
              version,
            },
      );
    }

    if (action === "update" && id) {
      return update(input, id);
    }

    if (action === "remove" && id) {
      return remove(input, id);
    }

    if (action === "list") {
      return list(input);
    }

    throw new UsageError(spec.usage);
  },
);
