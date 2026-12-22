import type { PickerDriver, PickerView, Session } from "~/usr/lib/runtime/ports";
import { decode, encode, messageOf } from "~/usr/lib/runtime/core";
import { link } from "~/usr/lib/runtime/core/port";
import { missing } from "~/usr/lib/runtime/filesystem/missing";
import { collect } from "~/usr/lib/runtime/package";
import { invoke, serveProgram, type ProgramContext } from "~/usr/lib/program";
import { providerModule } from "~/usr/lib/runtime/schema";
import type { create, Effect, Item } from "@packages/picker";

type Picker = ReturnType<typeof create>;

async function text(context: ProgramContext, path: string) {
  return (await context.fs.stat(path)) === missing
    ? undefined
    : decode(await context.fs.read(path));
}

async function listing(context: ProgramContext, path: string): Promise<Array<Item>> {
  try {
    const entries = await context.fs.list(path);

    return entries.map((entry) => ({
      name: entry.name,
      directory: entry.type === "directory",
    }));
  } catch {
    return [];
  }
}

async function walk(
  context: ProgramContext,
  picker: Picker,
  effects: ReadonlyArray<Effect>,
): Promise<void> {
  const [next] = collect(effects, "list");

  if (!next) {
    return;
  }

  const listings = await Promise.all(next.paths.map(async (path) => listing(context, path)));

  await walk(context, picker, picker.step({ listed: { listings } }));
}

async function apps(context: ProgramContext, picker: Picker, effects: ReadonlyArray<Effect>) {
  const [found] = collect(effects, "apps");

  if (!found) {
    return;
  }

  const listed = await listing(context, found.path);
  const records = listed.filter((item) => !item.directory);

  const sources = await Promise.all(
    records.map(async ({ name }) => {
      const path = `${found.path}/${name}`;

      return {
        path,
        text: (await text(context, path)) ?? "",
      };
    }),
  );

  picker.step({ apps: { sources } });
}

async function configure(context: ProgramContext, picker: Picker) {
  const [read] = collect(picker.step("load"), "read");

  const sources = await Promise.all(
    (read?.paths ?? []).map(async (path) => {
      const found = await text(context, path);

      return found === undefined
        ? []
        : [
            {
              path,
              text: found,
            },
          ];
    }),
  );

  const [loaded] = collect(picker.step({ configure: { sources: sources.flat() } }), "settings");

  const problems = loaded?.problems ?? [];

  context.stderr.write(problems.map((problem) => `${problem}\n`).join(""));

  return loaded?.settings;
}

async function act(context: ProgramContext, picker: Picker, value: string, isPrinted: boolean) {
  const effects = picker.step({
    choose: {
      at: Date.now(),
      print: isPrinted,
      value,
    },
  });

  const [recent] = collect(effects, "recent");

  if (recent) {
    await context.fs.write(recentPath(context), encode(recent.text));
  }

  const printed = collect(effects, "print").map((effect) => `${effect.text}\n`);

  context.stdout.write(printed.join(""));

  await Promise.all(
    collect(effects, "launch").map(async (launch) => invoke(context, "window@1", "open", launch)),
  );
}

function recentPath(context: ProgramContext) {
  return `${context.env["HOME"] ?? "/"}/.local/state/picker/recent`;
}

export function start(port: MessagePort, services: MessagePort, target: unknown) {
  const system = link<Session>(services);
  const provider = providerModule<typeof create>().parse(target).create;

  serveProgram(port, {
    async start(context) {
      const view = link<PickerView>(await system.call("driver"));
      const home = context.env["HOME"] ?? "/";

      const picker = provider({
        home,
        recent: (await text(context, recentPath(context))) ?? "",
      });

      const isPrint = context.args.length > 0;

      view.expose<PickerDriver>({
        filter: (query, limit) =>
          collect(
            picker.step({
              filter: {
                query,
                limit,
              },
            }),
            "matches",
          ).flatMap((effect) => effect.matches),
      });

      context.ready();

      try {
        const settings = await configure(context, picker);

        const started = picker.step({ walk: { roots: [...context.args] } });

        await Promise.all([walk(context, picker, started), apps(context, picker, started)]);

        const [value] = await view.call("open", {
          title: isPrint ? "Choose a file" : "Search",
          lines: settings?.lines ?? 12,
          position: settings?.position ?? "top",
        });

        if (value !== undefined) {
          await act(context, picker, value, isPrint);
        }

        context.exit(value === undefined && isPrint ? 1 : 0);
      } catch (error) {
        context.stderr.write(`picker: ${messageOf(error)}\n`);
        context.exit(1);
      }
    },
    stop() {
      system.close();
    },
  });
}
