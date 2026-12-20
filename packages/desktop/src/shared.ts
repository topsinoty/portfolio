import type { Shared } from "./types.ts";

export const home = "/home/visitor";

export function activeElement(): Element | undefined {
  return document.activeElement ?? undefined;
}

export function focusWindow(shared: Shared, id: number | undefined) {
  const content = id === undefined ? undefined : shared.windows.content(id);
  const target = content?.querySelector<HTMLElement>("textarea, .tty, input, button");

  target?.focus();
}

export function closed(shared: Shared, pid: number) {
  const { wm, opened, options, announce } = shared;
  const window = wm.byPid(pid);

  if (!window) {
    return;
  }

  const entry = opened.get(window.id);

  entry?.cleanup();
  opened.delete(window.id);
  wm.remove(window.id);
  announce(`${window.title} closed`);

  const next = wm.focused();

  if (next !== undefined) {
    focusWindow(shared, next);
  } else if (entry?.opener instanceof HTMLElement && entry.opener.isConnected) {
    entry.opener.focus();
  } else {
    options.page.main.focus();
  }
}
