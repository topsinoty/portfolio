import type { Shortcut } from "@packages/desktop";
import type { Direction } from "@packages/wm";
import { search } from "~/boot/desktop/search";
import { attempt, focusWindow } from "~/boot/desktop/shared";
import type { Shared } from "~/boot/desktop/types";
import { openTerminal } from "~/boot/desktop/windows";

const arrows = new Map<Shortcut, Direction>([
  ["left", "left"],
  ["right", "right"],
  ["up", "up"],
  ["down", "down"],
]);

function closeFocused(shared: Shared) {
  const focused = shared.wm.desk().focused;

  if (focused !== undefined) {
    shared.wm.send({ close: { id: focused } });
  }
}

function workspace(shared: Shared, space: number) {
  shared.wm.send({ switchWorkspace: { workspace: space } });

  if (space === 1) {
    shared.options.page.main.focus();
  } else {
    focusWindow(shared, shared.wm.desk().focused);
  }
}

function actionFor(shared: Shared, shortcut: Shortcut): (() => void) | undefined {
  const direction = arrows.get(shortcut);

  if (direction) {
    return () => {
      shared.wm.send({ focusToward: { direction } });
      focusWindow(shared, shared.wm.desk().focused);
    };
  }

  const actions = new Map<Shortcut, () => void>([
    ["enter", attempt(shared, openTerminal)],
    ["search", attempt(shared, search)],
    [
      "close",
      () => {
        closeFocused(shared);
      },
    ],
    [
      "workspaceOne",
      () => {
        workspace(shared, 1);
      },
    ],
    [
      "workspaceTwo",
      () => {
        workspace(shared, 2);
      },
    ],
  ]);

  return actions.get(shortcut);
}

export function shortcuts(shared: Shared) {
  return (event: KeyboardEvent) => {
    if (event.repeat || !event.getModifierState(shared.settings.wm.keys.modifier)) {
      return;
    }

    const shortcut = shared.logic.shortcut(event.key);
    const action = shortcut && actionFor(shared, shortcut);

    if (!action) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    action();
  };
}
