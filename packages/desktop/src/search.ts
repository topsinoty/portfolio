import { decode, encode } from "../../core/src/index.ts";
import {
  createPicker,
  formatRecent,
  parseRecent,
  pick,
  type Entry,
  type Picker,
} from "../../picker/src/index.ts";
import { isKernelPath } from "../../web-editor/src/index.ts";
import { walkFiles } from "./files.ts";
import { home } from "./shared.ts";
import type { Shared } from "./types.ts";
import { openEditor, openTerminal } from "./windows.ts";

const recentPath = `${home}/.local/state/picker/recent`;
const browseRoots = [home, "/srv/site", "/etc", "/boot", "/usr/local/bin", "/usr/bin", "/bin"];

function isHiddenPath(path: string) {
  const parts = path.split("/");

  return (
    isKernelPath(`${path}/`) || parts.some((part) => part.startsWith(".") && part !== ".config")
  );
}

async function recent(shared: Shared) {
  try {
    const bytes = await shared.options.fs.read(recentPath);

    return parseRecent(decode(bytes));
  } catch {
    return new Map<string, number>();
  }
}

async function remember(shared: Shared, picker: Picker, values: ReadonlyArray<string>) {
  const now = shared.options.now ?? Date.now;

  for (const value of values) {
    picker.remember(value, now());
  }

  try {
    const text = formatRecent(picker.recent());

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
  const picker = createPicker(entries, await recent(shared));
  const { lines, position } = shared.settings.picker;

  const values = await pick(document.body, {
    title,
    picker,
    lines,
    position,
    multiple: isMultiple,
  });

  await remember(shared, picker, values);

  return values;
}

async function fileEntries(shared: Shared, roots: ReadonlyArray<string>): Promise<Array<Entry>> {
  const paths = await walkFiles(shared.options.fs, roots, isHiddenPath);

  return paths.map((path) => ({
    value: `file:${path}`,
    label: path,
    kind: "file",
  }));
}

function appEntries(shared: Shared): Array<Entry> {
  const apps = shared.options.apps?.() ?? [];

  return apps.map((app) => ({
    value: `app:${app.name}`,
    label: app.name,
    kind: "app",
    description: app.description,
  }));
}

function commandEntries(shared: Shared): Array<Entry> {
  return shared.options.commands().map((binding) => ({
    value: `command:${binding.name}`,
    label: binding.name,
    kind: "command",
    description: binding.description,
  }));
}

export async function search(shared: Shared) {
  const sources = new Set(shared.settings.picker.sources);
  const files = sources.has("files") ? await fileEntries(shared, browseRoots) : [];
  const apps = sources.has("apps") ? appEntries(shared) : [];
  const commands = sources.has("commands") ? commandEntries(shared) : [];
  const [choice = ""] = await choose(shared, "Search", [...apps, ...commands, ...files]);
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
  const values = await choose(shared, "Choose an app", appEntries(shared));

  return values.map((value) => value.slice("app:".length));
}
