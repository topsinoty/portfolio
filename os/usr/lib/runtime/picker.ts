import type { PickerDriver, PickerView, Session } from "~/usr/lib/runtime/ports";
import { encode, messageOf } from "~/usr/lib/runtime/core";
import { link } from "~/usr/lib/runtime/core/port";
import { readSources, readText } from "~/usr/lib/runtime/filesystem/sources";
import { collect } from "~/usr/lib/runtime/package";
import { invoke, serveProgram, type ProgramContext } from "~/usr/lib/program";
import { create, type Effect, type Item } from "@packages/picker";

type Picker = ReturnType<typeof create>;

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
  const paths = listed.filter((item) => !item.directory).map(({ name }) => `${found.path}/${name}`);
  const sources = await readSources(context.fs, paths);

  picker.step({ apps: { sources } });
}

async function configure(context: ProgramContext, picker: Picker) {
  const [read] = collect(picker.step("load"), "read");

  const sources = await readSources(context.fs, read?.paths ?? []);
  const [loaded] = collect(picker.step({ configure: { sources } }), "settings");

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

export function start(port: MessagePort, services: MessagePort) {
  const system = link<Session>(services);

  serveProgram(port, {
    async start(context) {
      const view = link<PickerView>(await system.call("driver"));
      const home = context.env["HOME"] ?? "/";

      const picker = create({
        home,
        recent: (await readText(context.fs, recentPath(context))) ?? "",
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
