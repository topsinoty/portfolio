import { Command, UsageError, type Execute, type Invocation } from "~/lib/command";
import { decode, encode } from "~/lib/runtime/core";
import { sourceAddress } from "~/lib/runtime/pkgm";
import { contextIO, fetchPackage, runnable } from "~/lib/runtime/install";
import { missing } from "~/lib/runtime/filesystem/missing";
import {
  appsDirectory,
  requested,
  modulePath,
  parseApp,
  recordPath,
  appsFolder,
  describe,
} from "~/lib/runtime/apps";

async function isAccepted({ context }: Invocation, question: string) {
  const line = { text: "" };
  const answered = Promise.withResolvers<string>();

  context.stdout.write(question);

  const cancel = context.stdin.onData((data) => {
    context.stdout.write(data);
    line.text += data;

    if (line.text.includes("\r") || line.text.includes("\n")) {
      answered.resolve(line.text);
    }
  });

  const text = await answered.promise;

  cancel();
  context.stdout.write("\n");

  return text.trim().toLowerCase().startsWith("y");
}

async function install(input: Invocation) {
  const { context, argument } = input;
  const source = argument(1);
  const address = sourceAddress(source);

  if (address === undefined) {
    throw new UsageError(`No release found at ${source}`);
  }

  const io = contextIO(context);
  const { entry, wasm } = await fetchPackage(source, address, io);

  if (!entry.provides.includes("app@1")) {
    throw new UsageError(`${entry.id} is not an app`);
  }

  const asked = requested(entry);
  const question = `${entry.id} ${entry.version} asks for:\n${(await describe(context.fs, asked)) || "  nothing\n"}Install? [y/N] `;

  if (!(await isAccepted(input, question))) {
    throw new UsageError("Not installed");
  }

  context.stdout.write(`Preparing ${entry.id}\n`);

  const module = await runnable(wasm, io);
  const folder = appsFolder(context.env);
  const path = recordPath(folder, entry.id);

  const record = {
    entry,
    module: { size: module.byteLength },
    granted: asked,
  };

  if ((await context.fs.stat(folder)) === missing) {
    await context.fs.mkdir(folder);
  }

  await context.fs.write(modulePath(path), module);
  await context.fs.write(path, encode(JSON.stringify(record)));

  context.stdout.write(
    `Installed ${entry.id} ${entry.version}: run ${(entry.commands ?? []).join(", ")}\n`,
  );
}

async function remove(input: Invocation) {
  const { context, argument } = input;
  const path = recordPath(appsFolder(input.context.env), argument(1));

  if ((await context.fs.stat(path)) === missing) {
    throw new UsageError(`${argument(1)} is not installed`);
  }

  await context.fs.remove(path);

  if ((await context.fs.stat(modulePath(path))) !== missing) {
    await context.fs.remove(modulePath(path));
  }

  context.stdout.write(`Removed ${argument(1)}\n`);
}

async function listing(input: Invocation, text: string) {
  const { entry, grants } = parseApp(text);

  return `${entry.id} ${entry.version}: ${(entry.commands ?? []).join(", ")}\n${await describe(input.context.fs, grants)}\n`;
}

async function list(input: Invocation) {
  const { context } = input;
  const folder = appsFolder(input.context.env);

  if ((await context.fs.stat(folder)) === missing) {
    return;
  }

  const listed = await context.fs.list(folder);
  const records = listed.filter(({ name }) => name.endsWith(".json"));

  for (const { name } of records) {
    const text = decode(await context.fs.read(`${folder}/${name}`));

    context.stdout.write(await listing(input, text));
  }
}

const actions = new Map<string, Execute>([
  ["install", install],
  ["remove", remove],
  ["list", list],
]);

export const { spec, run } = new Command(
  {
    grants: {
      write: [appsDirectory],
      uses: ["packages@1"],
    },
    name: "pkgm",
    description: "Install, remove and list apps",
    subcommands: {
      install: {
        description: "Fetch an app, show what it asks for and install it if you agree",
        parameters: ["url"],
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
