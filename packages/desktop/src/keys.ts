import type { Direction } from "../../wm/src/index.ts";
import { search } from "./search.ts";
import { attempt, focusWindow } from "./shared.ts";
import type { Shared } from "./types.ts";
import { openTerminal } from "./windows.ts";

const arrows = new Map<string, Direction>([
  ["ArrowLeft", "left"],
  ["ArrowRight", "right"],
  ["ArrowUp", "up"],
  ["ArrowDown", "down"],
]);

function closeFocused(shared: Shared) {
  const focused = shared.wm.focused();

  if (focused !== undefined) {
    shared.wm.close(focused);
  }
}

function workspace(shared: Shared, space: number) {
  shared.wm.switchWorkspace(space);

  if (space === 1) {
    shared.options.page.main.focus();
  } else {
    focusWindow(shared, shared.wm.focused());
  }
}

function actionFor(shared: Shared, key: string): (() => void) | undefined {
  const direction = arrows.get(key);

  if (direction) {
    return () => {
      shared.wm.focusToward(direction);
      focusWindow(shared, shared.wm.focused());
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
