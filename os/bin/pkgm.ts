import * as z from "zod/mini";
import { createCommand, UsageError, type Invocation } from "~/lib/command";
import { call } from "~/lib/program";
import { decode, encode, expandHome, fingerprint } from "~/lib/runtime/core";
import { missing } from "~/lib/runtime/filesystem/missing";
import { parseDefinition, sourceAddress } from "~/lib/runtime/pkgm";
import { fetchPackage, runnable, type PackageIO } from "~/lib/runtime/install";
import { transpiler, transpilerFiles, transpilerFolder } from "~/lib/runtime/transpile";
import {
  appsDirectory,
  archivePath,
  modulePath,
  parseApp,
  recordPath,
  requested,
} from "~/lib/runtime/apps";

const downloaded = z.object({
  status: z.int(),
  body: z.instanceof(Uint8Array),
});

async function download({ context }: Invocation, url: string) {
  const { status, body } = downloaded.parse(await call(context, "packages@1", "download", { url }));

  return new Response(body, { status });
}

function directory({ context }: Invocation) {
  return expandHome(appsDirectory, context.env["HOME"] ?? "/");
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

async function meaning({ context }: Invocation, name: string) {
  const text = decode(await context.fs.read(`/share/interfaces/${name}.toml`));

  return `  ${name}: ${parseDefinition(name, text).description}\n`;
}

async function describe(input: Invocation, { read, write, uses }: ReturnType<typeof requested>) {
  const interfaces = await Promise.all(uses.map(async (name) => meaning(input, name)));

  const paths = Object.entries({
    read,
    write,
  })
    .filter(([, values]) => values.length > 0)
    .map(([kind, values]) => `  ${kind}: ${values.join(", ")}\n`);

  return [...paths, ...interfaces].join("");
}

async function witSources({ context }: Invocation) {
  const folder = "/share/interfaces";
  const entries = await context.fs.list(folder);

  return Promise.all(
    entries
      .filter(({ name }) => name.endsWith(".wit"))
      .map(async ({ name }): Promise<[string, string]> => [
        name,
        decode(await context.fs.read(`${folder}/${name}`)),
      ]),
  );
}

async function loadTranspiler({ context }: Invocation) {
  context.stdout.write("Preparing the installer\n");

  const files = await Promise.all(
    transpilerFiles.map(async (name): Promise<[string, Uint8Array<ArrayBuffer>]> => [
      name,
      new Uint8Array(await context.fs.read(`${transpilerFolder}/${name}`)),
    ]),
  );

  return transpiler(new Map(files));
}

async function install(input: Invocation) {
  const { context, argument } = input;
  const id = argument(1);
  const source = argument(2);
  const address = sourceAddress(source);

  if (address === undefined) {
    throw new UsageError(`No release found at ${source}`);
  }

  const io: PackageIO = {
    download: async (url) => download(input, url),
    definition: async (name) => decode(await context.fs.read(`/share/interfaces/${name}.toml`)),
    interfaces: async () => witSources(input),
    transpiler: async () => loadTranspiler(input),
  };

  const { entry, archive } = await fetchPackage(id, source, address, io);

  if (!entry.provides.includes("app@1")) {
    throw new UsageError(`${id} is not an app`);
  }

  if (entry.format !== "component") {
    throw new UsageError(`${id}: an app is a component, not ${entry.format}`);
  }

  const asked = requested(entry);
  const question = `${entry.id} ${entry.version} asks for:\n${(await describe(input, asked)) || "  nothing\n"}Install? [y/N] `;

  if (!(await isAccepted(input, question))) {
    throw new UsageError("Not installed");
  }

  context.stdout.write(`Preparing ${entry.id}\n`);

  const module = await runnable(entry, archive, io);
  const folder = directory(input);
  const path = recordPath(folder, entry.id);

  const record = encode(
    JSON.stringify({
      entry,
      module: await fingerprint(module),
      granted: asked,
    }),
  );

  if ((await context.fs.stat(folder)) === missing) {
    await context.fs.mkdir(folder);
  }

  await context.fs.write(archivePath(path), archive);
  await context.fs.write(modulePath(path), module);
  await context.fs.write(path, record);

  context.stdout.write(
    `Installed ${entry.id} ${entry.version}: run ${(entry.commands ?? []).join(", ")}\n`,
  );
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

const actions = new Map([
  ["install", install],
  ["remove", remove],
  ["list", list],
]);

export const { spec, run } = createCommand(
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

    await action(input);
  },
);
