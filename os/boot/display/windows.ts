import { TerminalView } from "~/boot/display/console";
import { connectTerminal, type TerminalDisplay, type Transcript } from "~/boot/display/terminal";
import { activeElement, windowOf } from "~/boot/display/shared";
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
  const display = connectTerminal(shared.options.tty, port, transcript);
  const opener = activeElement();

  await windowOf(shared, pid);

  const body = await windows.content(pid);
  const view = new TerminalView();

  view.tty = display;
  view.label = `Terminal ${String(pid)}`;
  body?.append(view);

  opened.set(pid, {
    opener,
    cleanup() {
      view.remove();
      display.close();
      shared.terminals.delete(pid);
    },
  });

  announce("Terminal opened");
  await view.updateComplete;
  view.fit();
  view.focus();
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

export async function openProgram(
  shared: Shared,
  command: string,
  parameters: ReadonlyArray<string>,
) {
  const bindings = await shared.options.commands();
  const binding = bindings.find((item) => item.name === command || item.path === command);

  if (!binding) {
    throw new Error(`${command}: command not found`);
  }

  await shared.wm.open(binding.path, parameters);
}
