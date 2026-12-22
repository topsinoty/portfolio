import { create, type Effect, type Item } from "@packages/picker";
import { encode, messageOf } from "~/usr/lib/runtime/core";
import type { FileSystem } from "~/usr/lib/runtime/filesystem";
import { collect } from "~/usr/lib/runtime/package";
import { readSources, readText } from "~/boot/sources";
import type { Display } from "~/boot/display/types";

type Parts = Readonly<{
  fs: FileSystem;
  home: string;
  display: Promise<Pick<Display, "pick" | "announce">>;
  open: (program: string, parameters: ReadonlyArray<string>) => Promise<unknown>;
}>;

export function createPicker({ fs, home, display, open }: Parts) {
  type Picker = ReturnType<typeof create>;

  const recentPath = `${home}/.local/state/picker/recent`;

  async function listing(path: string): Promise<Array<Item>> {
    try {
      const entries = await fs.list(path);

      return entries.map((entry) => ({
        name: entry.name,
        directory: entry.type === "directory",
      }));
    } catch {
      return [];
    }
  }

  async function walk(picker: Picker, effects: ReadonlyArray<Effect>): Promise<void> {
    const [next] = collect(effects, "list");

    if (!next) {
      return;
    }

    const listings = await Promise.all(next.paths.map(async (path) => listing(path)));

    await walk(picker, picker.step({ listed: { listings } }));
  }

  async function apps(picker: Picker, effects: ReadonlyArray<Effect>) {
    const [found] = collect(effects, "apps");

    if (!found) {
      return;
    }

    const listed = await listing(found.path);
    const records = listed.filter((item) => !item.directory);
    const paths = records.map(({ name }) => `${found.path}/${name}`);

    picker.step({ apps: { sources: await readSources(fs, paths) } });
  }

  async function configure(picker: Picker, announce: (text: string) => void) {
    const [read] = collect(picker.step("load"), "read");
    const sources = await readSources(fs, read?.paths ?? []);
    const [loaded] = collect(picker.step({ configure: { sources } }), "settings");
    const [problem] = loaded?.problems ?? [];

    if (problem) {
      announce(problem);
    }

    return loaded?.settings;
  }

  async function choose(picker: Picker, value: string) {
    const effects = picker.step({
      choose: {
        at: Date.now(),
        print: false,
        value,
      },
    });

    const [recent] = collect(effects, "recent");

    if (recent) {
      await fs.write(recentPath, encode(recent.text));
    }

    await Promise.all(
      collect(effects, "launch").map(async ({ program, args }) => open(program, args)),
    );
  }

  async function search(roots: ReadonlyArray<string>) {
    const screen = await display;

    const picker = create({
      home,
      recent: (await readText(fs, recentPath)) ?? "",
    });

    const settings = await configure(picker, (text) => {
      screen.announce(text);
    });

    const started = picker.step({ walk: { roots: [...roots] } });

    await Promise.all([walk(picker, started), apps(picker, started)]);

    const filter = (query: string, limit: number) => {
      const effects = picker.step({
        filter: {
          query,
          limit,
        },
      });

      return Promise.resolve(collect(effects, "matches").flatMap((effect) => effect.matches));
    };

    const [value] = await screen.pick(
      {
        title: "Search",
        lines: settings?.lines ?? 12,
        position: settings?.position ?? "top",
      },
      filter,
    );

    if (value !== undefined) {
      await choose(picker, value);
    }
  }

  return async (roots: ReadonlyArray<string>) => {
    try {
      await search(roots);
    } catch (error) {
      const screen = await display;

      screen.announce(`picker: ${messageOf(error)}`);
    }
  };
}
