import { messageOf } from "../../core/src/index.ts";
import type { ProgramContext, Registration } from "../../kernel/src/index.ts";
import { connectTerminal, mountTerminal, serveTty } from "../../tty/src/index.ts";
import { createEditor, mountEditor, type Editor } from "../../web-editor/src/index.ts";
import { activeElement, closed, focusWindow, home } from "./shared.ts";
import type { Shared } from "./types.ts";

export async function openTerminal(shared: Shared, line?: string) {
  const { wm, windows, opened, options, announce } = shared;
  const channel = new MessageChannel();
  const tty = serveTty(channel.port1);
  const display = connectTerminal(channel.port2);
  const opener = activeElement();

  const ticket = options.kernel.spawn("sh", [], {
    ...tty.attach(),
    cwd: home,
  });

  const id = wm.create({
    pid: ticket.pid,
    title: "Terminal",
    workspace: wm.workspace(),
  });

  const body = windows.content(id);
  const view = body ? mountTerminal(body, display, `Terminal ${String(ticket.pid)}`) : undefined;

  options.kernel.setWindow(ticket.pid, String(id));

  opened.set(id, {
    opener,
    cleanup() {
      view?.dispose();
      tty.dispose();
      display.close();
    },
  });

  if (!(await ticket.ready)) {
    closed(shared, ticket.pid);

    return undefined;
  }

  announce("Terminal opened");
  view?.fit();
  view?.focus();

  if (line !== undefined) {
    tty.input(`${line}\r`);
  }

  return ticket.pid;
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

async function startEditor(shared: Shared, context: ProgramContext) {
  const { wm, windows, opened, options, announce } = shared;
  const [path = `${home}/notes.txt`, line = "1"] = context.args;
  const editor = createEditor(context.fs);
  const opener = activeElement();

  await editor.open(path, Number(line) || 1);

  const id = wm.create({
    pid: context.pid,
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

  options.kernel.setWindow(context.pid, String(id));

  opened.set(id, {
    opener,
    editor,
    cleanup() {
      stop();
      view?.dispose();
    },
  });

  context.ready();
  announce(`Editing ${path}`);
  view?.focus();
}

export function editorRegistration(shared: Shared): Registration {
  return {
    name: "edit",
    package: "web-editor",
    version: "0.1.0",
    kind: "window",
    read: ["/"],
    write: ["/"],
    publicArgs: (parameters) => parameters.slice(0, 1),
    create: () => ({
      start: async (context) => startEditor(shared, context),
      stop: () => undefined,
    }),
  };
}

export async function openEditor(shared: Shared, path: string, line = 1) {
  const existing = shared.opened.entries().find(([, item]) => item.editor?.path() === path);

  if (existing) {
    const [id] = existing;

    shared.wm.focus(id);
    focusWindow(shared, id);

    return;
  }

  const ticket = shared.options.kernel.spawn("edit", [path, String(line)]);

  if (!(await ticket.ready)) {
    throw new Error(`${path} could not be opened. Check the path with ls.`);
  }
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
