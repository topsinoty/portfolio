import { messageOf } from "../../core/src/index.ts";
import { connectTerminal, mountTerminal, type TerminalDisplay } from "../../tty/src/index.ts";
import { createEditor, mountEditor, type Editor } from "../../web-editor/src/index.ts";
import { activeElement, focusWindow, home } from "./shared.ts";
import type { Shared } from "./types.ts";

function terminalOf(shared: Shared, pid: number) {
  const pending = shared.terminals.get(pid) ?? Promise.withResolvers<TerminalDisplay>();

  shared.terminals.set(pid, pending);

  return pending;
}

export function showTerminal(shared: Shared, pid: number, port: MessagePort) {
  const { wm, windows, opened, announce } = shared;
  const display = connectTerminal(port);
  const opener = activeElement();

  const id = wm.create({
    pid,
    title: "Terminal",
    workspace: wm.workspace(),
  });

  const body = windows.content(id);
  const view = body ? mountTerminal(body, display, `Terminal ${String(pid)}`) : undefined;

  opened.set(id, {
    opener,
    cleanup() {
      view?.dispose();
      display.close();
      shared.terminals.delete(pid);
    },
  });

  announce("Terminal opened");
  view?.fit();
  view?.focus();
  terminalOf(shared, pid).resolve(display);
}

export async function openTerminal(shared: Shared, line?: string) {
  const pid = await shared.options.system.spawn("sh", []);

  if (line !== undefined) {
    const display = await terminalOf(shared, pid).promise;

    display.input(`${line}\r`);
  }

  return pid;
}

async function check(shared: Shared, editor: Editor) {
  const path = editor.path();
  const run = shared.options.check;

  if (!run || path === undefined) {
    return;
  }

  try {
    const problems = await run(path);

    editor.setProblems(problems);
  } catch (error) {
    editor.setProblems([
      {
        line: 1,
        column: 1,
        message: `Check could not run: ${messageOf(error)}`,
      },
    ]);
  }
}

export async function showEditor(shared: Shared, pid: number, parameters: ReadonlyArray<string>) {
  const { wm, windows, opened, options, announce } = shared;
  const [path = `${home}/notes.txt`, line = "1"] = parameters;
  const editor = createEditor(options.fs);
  const opener = activeElement();

  await editor.open(path, Number(line) || 1);

  const id = wm.create({
    pid,
    title: path.split("/").at(-1) ?? path,
    workspace: 2,
  });

  const body = windows.content(id);
  const view = body ? mountEditor(body, editor) : undefined;
  let last = editor.status();

  const stop = editor.subscribe(() => {
    const state = editor.status();

    if (last === "pending" && (state === "saved" || state === "memory")) {
      void check(shared, editor);
    }

    last = state;
  });

  opened.set(id, {
    opener,
    editor,
    cleanup() {
      stop();
      view?.dispose();
    },
  });

  announce(`Editing ${path}`);
  view?.focus();
}

export async function openEditor(shared: Shared, path: string, line = 1) {
  const existing = shared.opened.entries().find(([, item]) => item.editor?.path() === path);

  if (existing) {
    const [id] = existing;

    shared.wm.focus(id);
    focusWindow(shared, id);

    return;
  }

  await shared.options.system.spawn("edit", [path, String(line)]);
}

export function unsaved(shared: Shared) {
  const editors = shared.opened
    .values()
    .map((item) => item.editor)
    .filter((editor): editor is Editor => editor?.status() === "pending")
    .toArray();

  return editors.map((editor) => ({
    path: editor.path() ?? "untitled.txt",
    text: editor.text(),
  }));
}
