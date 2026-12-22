import { search } from "~/boot/display/search";
import { attempt, focusWindow } from "~/boot/display/shared";
import type { Shared } from "~/boot/display/types";
import type { Desk } from "@packages/wm";

function focusDesk(shared: Shared, { focused, workspace, page }: Desk) {
  if (focused !== undefined) {
    focusWindow(shared, focused);

    return;
  }

  if (workspace === page) {
    shared.options.page.main.focus();
  }
}

export function shortcuts(shared: Shared) {
  const { wm } = shared;
  const find = attempt(shared, search);

  async function send(key: string) {
    const reply = await wm.key(key);

    focusDesk(shared, reply.desk);

    if (reply.search) {
      find();
    }
  }

  return (event: KeyboardEvent) => {
    const { grabs } = wm.desk();

    if (
      event.repeat ||
      !event.getModifierState(grabs.modifier) ||
      !grabs.keys.includes(event.key)
    ) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    attempt(shared, async () => send(event.key))();
  };
}
