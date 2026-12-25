import type { manager } from "@modules/window@1";
import { attempt, focusWindow } from "~/boot/display/shared";
import type { Shared } from "~/boot/display/types";

const modifierKeys: Record<manager.Modifier, string> = {
  alt: "Alt",
  control: "Control",
  meta: "Meta",
};

function focusDesk(shared: Shared, { focused, workspace, page }: manager.Desk) {
  if (focused !== undefined) {
    void focusWindow(shared, focused);

    return;
  }

  if (workspace === page) {
    shared.options.page.main.focus();
  }
}

export function shortcuts(shared: Shared) {
  const { wm } = shared;

  async function send(key: string) {
    focusDesk(shared, await wm.key(key));
  }

  return (event: KeyboardEvent) => {
    const { grabs } = wm.desk();

    if (
      event.repeat ||
      !event.getModifierState(modifierKeys[grabs.modifier]) ||
      !grabs.keys.includes(event.key)
    ) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    attempt(shared, async () => send(event.key))();
  };
}
