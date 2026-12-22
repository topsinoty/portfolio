import type { Shared } from "~/boot/display/types";
import { attempt } from "~/boot/display/shared";

const idleLimit = 5 * 60 * 1000;
const activity = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"];

export async function requestExit(shared: Shared) {
  await shared.options.exit();
}

export function exitWhenIdle(shared: Shared): () => void {
  const idle = attempt(shared, async () => requestExit(shared));

  let timer = setTimeout(idle, idleLimit);

  const restart = () => {
    clearTimeout(timer);
    timer = setTimeout(idle, idleLimit);
  };

  for (const name of activity) {
    document.addEventListener(name, restart, {
      capture: true,
      passive: true,
    });
  }

  return () => {
    clearTimeout(timer);

    for (const name of activity) {
      document.removeEventListener(name, restart, { capture: true });
    }
  };
}
