import { messageOf } from "~/lib/runtime/core";
import type { Shared } from "~/boot/display/types";

export function activeElement(): Element | undefined {
  return document.activeElement ?? undefined;
}

export async function focusWindow(shared: Shared, surface: number) {
  const view = await shared.windows.content(surface);

  view?.focus();
}

export async function keepFocus(shared: Shared) {
  const active = activeElement();
  const { focused } = shared.surfaces.desk;

  if (focused !== undefined && (active === undefined || active === document.body)) {
    await focusWindow(shared, focused);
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
