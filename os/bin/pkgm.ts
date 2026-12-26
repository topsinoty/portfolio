import { Command, UsageError, type Execute, type Invocation } from "~/lib/command";
import { decode, encode, readResponse } from "~/lib/runtime/core";
import { parse } from "smol-toml";
import { parseMetadata, sourceAddress } from "~/lib/runtime/pkgm";
import {
  bootInstalls,
  installedFile,
  installedFolder,
  installedPlace,
} from "~/lib/runtime/installed";
import { checkPackage, contextIO, fetchPackage, runnable } from "~/lib/runtime/install";
import { missing } from "~/lib/runtime/filesystem/missing";
import { lockFolder, lockPackages } from "~/lib/runtime/lock";
import {
  appsDirectory,
  modulePath,
  readApp,
  appRecord,
  recordPath,
  appsFolder,
  appRecords,
  describe,
  installedInterfaces,
  removable,
} from "~/lib/runtime/apps";

function io(context: Invocation["context"]) {
  const folder = appsFolder(context.env);

  return contextIO(context, async (except) => installedInterfaces(context.fs, folder, except));
}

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

  const packageIO = io(context);
  const { entry, wasm } = await fetchPackage(source, address, packageIO);

  if (!entry.provides.includes("app@1")) {
    throw new UsageError(`${entry.id} is not an app`);
  }

  const record = appRecord(entry);
  const { granted } = readApp(record);
  const question = `${entry.id} ${entry.version} asks for:\n${describe(granted, await packageIO.interfaces()) || "  nothing\n"}Install? [y/N] `;

  if (!(await isAccepted(input, question))) {
    throw new UsageError("Not installed");
  }

  context.stdout.write(`Preparing ${entry.id}\n`);

  const module = runnable(wasm);
  const folder = appsFolder(context.env);
  const path = recordPath(folder, entry.id);

  if ((await context.fs.stat(folder)) === missing) {
    await context.fs.mkdir(folder);
  }

  await context.fs.write(modulePath(path), module);
  await context.fs.write(path, encode(record));

  context.stdout.write(
    `Installed ${entry.id} ${entry.version}: run ${(entry.commands ?? []).join(", ")}\n`,
  );
}

async function remove(input: Invocation) {
  const { context, argument } = input;
  const folder = appsFolder(input.context.env);
  const path = recordPath(folder, argument(1));

  if ((await context.fs.stat(path)) === missing) {
    throw new UsageError(`${argument(1)} is not installed`);
  }

  removable(argument(1), await appRecords(context.fs, folder));

  await context.fs.remove(path);

  if ((await context.fs.stat(modulePath(path))) !== missing) {
    await context.fs.remove(modulePath(path));
  }

  context.stdout.write(`Removed ${argument(1)}\n`);
}

async function list({ context }: Invocation) {
  const known = await io(context).interfaces();
  const records = await appRecords(context.fs, appsFolder(context.env));

  for (const text of records) {
    const { entry, granted } = readApp(text);

    context.stdout.write(
      `${entry.id} ${entry.version}: ${(entry.commands ?? []).join(", ")}\n${describe(granted, known)}\n`,
    );
  }
}

async function readFile(context: Invocation["context"], path: string) {
  return decode(await context.fs.read(path));
}

async function setup({ context }: Invocation) {
  const lockText = await readFile(context, "/var/lib/pkgm/boot.lock");
  const packagesText = await readFile(context, "/etc/packages.toml");
  const lock = parseMetadata("lock", JSON.parse(lockText));
  const packages = parseMetadata("packages", parse(packagesText));
  const stateDirectory = context.env["STATE_DIR"] ?? "/";
  const folder = installedFolder(stateDirectory);
  const wanted = bootInstalls(lock, packages);
  const found = await Promise.all(
    wanted.map(async (entry) => context.fs.stat(installedFile(stateDirectory, entry))),
  );
  const absent = wanted.filter((_entry, index) => found.at(index) === missing);

  if (absent.length === 0) {
    return;
  }

  const packageIO = io(context);

  if ((await context.fs.stat(folder)) === missing) {
    await context.fs.mkdir(folder);
  }

  for (const entry of absent) {
    const wasm = await readResponse(await packageIO.download(entry.url));

    await checkPackage(entry, wasm, packageIO);
    await context.fs.write(installedFile(stateDirectory, entry), runnable(wasm));
    context.stdout.write(`Installed ${entry.id} ${entry.version}\n`);
  }
}

async function pin(input: Invocation) {
  const { context } = input;
  const words = input.parameters.slice(1);
  const isUpdate = words.join(" ") === "update";

  if (!isUpdate && words.length > 0) {
    throw new UsageError("Use pkgm lock [update]");
  }

  const resolution = isUpdate ? "update" : "lock";
  const { files } = await lockPackages(
    {
      packages: await readFile(context, "/etc/packages.toml"),
      meta: await readFile(context, `${lockFolder}/meta.json`),
      resolution,
    },
    io(context),
  );

  for (const [path, text] of files) {
    if (text === (await readFile(context, path))) {
      context.stdout.write(`Kept ${path}\n`);
    } else {
      await context.fs.write(path, encode(text));
      context.stdout.write(`Wrote ${path}\n`);
    }
  }
}

const actions = new Map<string, Execute>([
  ["install", install],
  ["remove", remove],
  ["list", list],
  ["setup", setup],
  ["lock", pin],
]);

export const { spec, run } = new Command(
  {
    grants: { write: [appsDirectory, installedPlace, lockFolder], uses: ["packages@1"] },
    name: "pkgm",
    description: "Install, remove and list apps",
    subcommands: {
      install: {
        description: "Fetch an app, show what it asks for and install it if you agree",
        parameters: ["url"],
      },
      remove: { description: "Remove an installed app", parameters: ["id"] },
      list: { description: "List installed apps and what they were granted" },
      setup: {
        description: "Install the system packages the boot lock takes from their own sources",
      },
      lock: {
        description: "Pin /etc/packages.toml into /var/lib/pkgm; update refetches every source",
        args: true,
      },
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
