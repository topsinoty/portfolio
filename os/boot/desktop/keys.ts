import type { Direction } from "@packages/wm";
import { search } from "~/boot/desktop/search";
import { attempt, focusWindow } from "~/boot/desktop/shared";
import type { Shared } from "~/boot/desktop/types";
import { openTerminal } from "~/boot/desktop/windows";

const arrows = new Map<string, Direction>([
  ["ArrowLeft", "left"],
  ["ArrowRight", "right"],
  ["ArrowUp", "up"],
  ["ArrowDown", "down"],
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

function actionFor(shared: Shared, key: string): (() => void) | undefined {
  const direction = arrows.get(key);

  if (direction) {
    return () => {
      shared.wm.send({ focusToward: { direction } });
      focusWindow(shared, shared.wm.desk().focused);
    };
  }

  const actions = new Map<string, () => void>([
    ["Enter", attempt(shared, openTerminal)],
    [" ", attempt(shared, search)],
    [
      "q",
      () => {
        closeFocused(shared);
      },
    ],
    [
      "1",
      () => {
        workspace(shared, 1);
      },
    ],
    [
      "2",
      () => {
        workspace(shared, 2);
      },
    ],
  ]);

  return actions.get(key.length === 1 ? key.toLowerCase() : key);
}

export function shortcuts(shared: Shared) {
  return (event: KeyboardEvent) => {
    if (event.repeat || !event.getModifierState(shared.settings.wm.keys.modifier)) {
      return;
    }

    const action = actionFor(shared, event.key);

    if (!action) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    action();
  };
}
