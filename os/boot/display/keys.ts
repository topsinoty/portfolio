import { focusWindow } from "~/boot/display/shared";
import type { Shared } from "~/boot/display/types";

export function shortcuts(shared: Shared) {
  const { surfaces } = shared;

  return (event: KeyboardEvent) => {
    const { modifier, keys } = surfaces.grabs;

    if (event.repeat || !event.getModifierState(modifier) || !keys.includes(event.key)) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    surfaces.key(event.key);
  };
}

export function focusDesk(shared: Shared) {
  const { focused, workspace, page } = shared.surfaces.desk;

  if (focused !== undefined) {
    void focusWindow(shared, focused);
  } else if (workspace === page) {
    shared.options.page.main.focus();
  }
}
