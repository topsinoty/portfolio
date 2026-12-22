import { mountTerminal } from "~/boot/display/console";
import { connectTerminal, type TerminalDisplay, type Transcript } from "~/boot/display/terminal";
import { connectEditor, type EditorHandle } from "~/boot/display/editing";
import { mountEditor } from "~/boot/display/editor";
import { activeElement, focusWindow, home, windowOf } from "~/boot/display/shared";
import type { Shared } from "~/boot/display/types";

function terminalOf(shared: Shared, pid: number) {
  const pending = shared.terminals.get(pid) ?? Promise.withResolvers<TerminalDisplay>();

  shared.terminals.set(pid, pending);

  return pending;
}

export async function showTerminal(
  shared: Shared,
  pid: number,
  port: MessagePort,
  transcript: Transcript,
) {
  const { windows, opened, announce } = shared;
  const display = connectTerminal(port, transcript);
  const opener = activeElement();

  await windowOf(shared, pid);

  const body = windows.content(pid);
  const view = body ? mountTerminal(body, display, `Terminal ${String(pid)}`) : undefined;

  opened.set(pid, {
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
  const pid = await shared.wm.open("sh", []);

  if (line !== undefined) {
    const display = await terminalOf(shared, pid).promise;

    display.input(`${line}\r`);
  }

  return pid;
}

export async function showEditor(shared: Shared, pid: number, parameters: ReadonlyArray<string>) {
  const { windows, opened, options, announce } = shared;
  const [path = `${home}/notes.txt`, line = "1"] = parameters;
  const editor = connectEditor(options.fs);
  const opener = activeElement();

  await editor.open(path, Number(line) || 1);

  await windowOf(shared, pid);

  const body = windows.content(pid);
  const view = body ? mountEditor(body, editor) : undefined;

  opened.set(pid, {
    opener,
    editor,
    cleanup() {
      view?.dispose();
    },
  });

  announce(`Editing ${path}`);
  view?.focus();
}

export async function openEditor(shared: Shared, path: string, line = 1) {
  const existing = shared.opened.entries().find(([, item]) => item.editor?.state().path === path);

  const [pid] = existing ?? [];
  const window = shared.wm.desk().windows.find((item) => item.pid === pid);

  if (window) {
    shared.wm.send({ focus: { id: window.id } });
    focusWindow(shared, window.id);

    return;
  }

  await shared.wm.open("edit", [path, String(line)]);
}

export function unsaved(shared: Shared) {
  const editors = shared.opened
    .values()
    .map((item) => item.editor)
    .filter((editor): editor is EditorHandle => editor?.state().status === "pending")
    .toArray();

  return editors.map((editor) => ({
    path: editor.state().path ?? "untitled.txt",
    text: editor.state().value,
  }));
}
