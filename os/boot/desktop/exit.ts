import type { Exit, Choice, Shared } from "~/boot/desktop/types";
import { choose, download } from "~/boot/desktop/dialog";
import { unsaved } from "~/boot/desktop/windows";
import { attempt } from "~/boot/desktop/shared";

const idleLimit = 5 * 60 * 1000;
const activity = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"];

const choices: ReadonlyArray<Choice<Exit>> = [
  {
    value: "download",
    label: "Download and exit",
  },
  {
    value: "discard",
    label: "Exit without saving",
  },
  {
    value: "cancel",
    label: "Keep working",
  },
];

export async function requestExit(shared: Shared) {
  const pending = unsaved(shared);
  const noun = pending.length === 1 ? "file has" : "files have";

  const choice =
    pending.length > 0
      ? await choose(
          `${String(pending.length)} open ${noun} unsaved changes.`,
          pending.map((item) => item.path),
          choices,
          "cancel",
        )
      : "discard";

  if (choice === "cancel") {
    return;
  }

  if (choice === "download") {
    for (const item of pending) {
      download(item.path.split("/").at(-1) ?? "file.txt", item.text, "text/plain");
    }
  }

  await shared.options.exit();
}

export function exitWhenIdle(shared: Shared): () => void {
  const idle = attempt(shared, async () => {
    if (unsaved(shared).length === 0) {
      await shared.options.exit();
    }
  });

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
