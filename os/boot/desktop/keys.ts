import { search } from "~/boot/desktop/search";
import { attempt, focusWindow } from "~/boot/desktop/shared";
import type { Shared } from "~/boot/desktop/types";
import { openTerminal } from "~/boot/desktop/windows";

export function shortcuts(shared: Shared) {
  const { wm } = shared;

  const handlers = {
    openTerminal: attempt(shared, openTerminal),
    search: attempt(shared, search),
    focusPage() {
      shared.options.page.main.focus();
    },
    focusWindow() {
      focusWindow(shared, wm.desk().focused);
    },
  };

  return (event: KeyboardEvent) => {
    const actions = shared.logic.shortcut({
      key: event.key,
      modified: event.getModifierState(shared.settings.wm.keys.modifier),
      repeat: event.repeat,
      focused: wm.desk().focused,
    });

    if (!actions) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    for (const action of actions) {
      if (typeof action === "string") {
        handlers[action]();
      } else {
        wm.send(action);
      }
    }
  };
}
