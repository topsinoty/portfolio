import { decode, encode } from "~/usr/lib/runtime/core";
import { create, type Effect, type Entry, type Message } from "@packages/picker";
import { pick } from "~/boot/desktop/pick";
import { home } from "~/boot/desktop/shared";
import type { Shared } from "~/boot/desktop/types";
import { openEditor, openTerminal } from "~/boot/desktop/windows";

const recentPath = `${home}/.local/state/picker/recent`;
const browseRoots = [home, "/srv/site", "/etc", "/boot", "/usr/local/bin", "/usr/bin", "/bin"];

type Picker = ReturnType<typeof create>;

async function recent(shared: Shared) {
  try {
    return decode(await shared.options.fs.read(recentPath));
  } catch {
    return "";
  }
}

function step(picker: Picker, message: Message) {
  const effects: Array<Effect> = picker.step(message);

  return effects;
}

function matches(picker: Picker, query: string, limit: number) {
  return step(picker, {
    filter: {
      query,
      limit,
    },
  }).flatMap((effect) => ("matches" in effect ? effect.matches.matches : []));
}

async function remember(shared: Shared, picker: Picker, values: ReadonlyArray<string>) {
  const now = shared.options.now ?? Date.now;

  const saved: { text?: string } = {};

  for (const value of values) {
    const effects = step(picker, {
      remember: {
        value,
        at: now(),
      },
    });

    for (const effect of effects) {
      if ("recent" in effect) {
        saved.text = effect.recent.text;
      }
    }
  }

  const { text } = saved;

  if (text === undefined) {
    return;
  }

  try {
    await shared.options.fs.write(recentPath, encode(text));
  } catch {
    shared.announce("Recent picks could not be saved");
  }
}

async function choose(
  shared: Shared,
  title: string,
  entries: ReadonlyArray<Entry>,
  isMultiple = false,
) {
  const picker = create({
    entries: [...entries],
    recent: await recent(shared),
  });

  const { lines, position } = shared.settings.picker;

  const values = await pick(document.body, {
    title,
    lines,
    position,
    picker: { filter: (query, limit) => matches(picker, query, limit) },
    multiple: isMultiple,
  });

  await remember(shared, picker, values);

  return values;
}

async function fileEntries(shared: Shared, roots: ReadonlyArray<string>): Promise<Array<Entry>> {
  const paths = await shared.logic.walk(roots);

  return shared.logic.searchEntries([], [], paths);
}

export async function search(shared: Shared) {
  const sources = new Set(shared.settings.picker.sources);
  const files = sources.has("files") ? await shared.logic.walk(browseRoots) : [];
  const apps = sources.has("apps") ? (shared.options.apps?.() ?? []) : [];
  const commands = sources.has("commands") ? await shared.options.commands() : [];
  const entries = shared.logic.searchEntries(apps, commands, files);
  const [choice = ""] = await choose(shared, "Search", entries);
  const split = choice.indexOf(":");
  const value = choice.slice(split + 1);

  const actions = new Map<string, () => Promise<unknown>>([
    ["command", async () => openTerminal(shared, value)],
    ["file", async () => openEditor(shared, value)],
    [
      "app",
      () => {
        shared.options.launch?.(value);

        return Promise.resolve();
      },
    ],
  ]);

  await actions.get(choice.slice(0, split))?.();
}

export async function pickFiles(shared: Shared, start = home, isMultiple = false) {
  const entries = await fileEntries(shared, [start]);

  const values = await choose(
    shared,
    `Choose ${isMultiple ? "files" : "a file"}`,
    entries,
    isMultiple,
  );

  return values.map((value) => value.slice("file:".length));
}

export async function pickApps(shared: Shared) {
  const apps = shared.options.apps?.() ?? [];
  const values = await choose(shared, "Choose an app", shared.logic.searchEntries(apps, [], []));

  return values.map((value) => value.slice("app:".length));
}
