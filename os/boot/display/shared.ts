import { messageOf } from "~/usr/lib/runtime/core";
import type { Shared } from "~/boot/display/types";

export const home = "/home/visitor";

export function activeElement(): Element | undefined {
  return document.activeElement ?? undefined;
}

export function focusWindow(shared: Shared, id: number | undefined) {
  const pid = shared.wm.desk().windows.find((item) => item.id === id)?.pid;
  const content = pid === undefined ? undefined : shared.windows.content(pid);

  const target = ["textarea", ".tty", "input", "button"]
    .map((selector) => content?.querySelector<HTMLElement>(selector))
    .find((found) => found !== null && found !== undefined);

  target?.focus();
}

export function keepFocus(shared: Shared) {
  const active = activeElement();

  if (active === undefined || active === document.body) {
    focusWindow(shared, shared.wm.desk().focused);
  }
}

export function forget(shared: Shared) {
  const { wm, opened, options, announce, isAlive } = shared;

  const gone = opened
    .entries()
    .filter(([pid]) => wm.desk().windows.every((item) => item.pid !== pid) && !isAlive(pid));

  for (const [pid, entry] of gone) {
    entry.cleanup();
    opened.delete(pid);
    announce("Window closed");

    const next = wm.desk().focused;

    if (next !== undefined) {
      focusWindow(shared, next);
    } else if (entry.opener instanceof HTMLElement && entry.opener.isConnected) {
      entry.opener.focus();
    } else {
      options.page.main.focus();
    }
  }
}

export async function windowOf(shared: Shared, pid: number) {
  const { wm } = shared;
  const { promise, resolve } = Promise.withResolvers<number>();

  const check = () => {
    const window = wm.desk().windows.find((item) => item.pid === pid);

    if (window) {
      resolve(window.id);
    }
  };

  const stop = wm.subscribe(check);

  check();

  try {
    return await promise;
  } finally {
    stop();
  }
}

export function attempt(shared: Shared, task: (shared: Shared) => Promise<unknown>) {
  return () => {
    void (async () => {
      try {
        await task(shared);
      } catch (error) {
        shared.announce(messageOf(error));
      }
    })();
  };
}
