import { createCommand, UsageError, type Execute, type Invocation } from "~/lib/command";
import { decode } from "~/lib/runtime/core";
import { describe, directory } from "~/lib/commands/apps";
import { missing } from "~/lib/runtime/filesystem/missing";
import {
  appsDirectory,
  archivePath,
  installer,
  modulePath,
  parseApp,
  recordPath,
} from "~/lib/runtime/apps";

async function install({ context, argument }: Invocation) {
  const { pid } = await context.sys.spawn(installer, [argument(1), argument(2)]);
  const { code } = await context.sys.wait(pid);

  return code;
}

async function remove(input: Invocation) {
  const { context, argument } = input;
  const path = recordPath(directory(input), argument(1));

  if ((await context.fs.stat(path)) === missing) {
    throw new UsageError(`${argument(1)} is not installed`);
  }

  await context.fs.remove(path);
  await context.fs.remove(archivePath(path));

  if ((await context.fs.stat(modulePath(path))) !== missing) {
    await context.fs.remove(modulePath(path));
  }

  context.stdout.write(`Removed ${argument(1)}\n`);
}

async function listing(input: Invocation, id: string, text: string) {
  try {
    const { entry, grants } = parseApp(text);

    return `${entry.id} ${entry.version}: ${(entry.commands ?? []).join(", ")}\n${await describe(input, grants)}\n`;
  } catch {
    return `${id}: installed before components, run pkgm remove ${id} and install it again\n`;
  }
}

async function list(input: Invocation) {
  const { context } = input;
  const folder = directory(input);

  if ((await context.fs.stat(folder)) === missing) {
    return;
  }

  const listed = await context.fs.list(folder);
  const records = listed.filter(({ name }) => name.endsWith(".json"));

  for (const { name } of records) {
    const text = decode(await context.fs.read(`${folder}/${name}`));

    context.stdout.write(await listing(input, name.slice(0, -".json".length), text));
  }
}

const actions = new Map<string, Execute>([
  ["install", install],
  ["remove", remove],
  ["list", list],
]);

export const { spec, run } = createCommand(
  {
    grants: {
      write: [appsDirectory],
      canSpawn: true,
    },
    name: "pkgm",
    description: "Install, remove and list apps",
    subcommands: {
      install: {
        description: "Fetch an app, show what it asks for and install it if you agree",
        parameters: ["id", "source"],
      },
      remove: {
        description: "Remove an installed app",
        parameters: ["id"],
      },
      list: { description: "List installed apps and what they were granted" },
    },
  },
  async (input) => {
    const action = actions.get(input.argument(0));

    if (!action) {
      throw new UsageError(`Unknown subcommand ${input.argument(0)}`);
    }

    return action(input);
  },
);
