import { choose, download, type Choice } from "./dialog.ts";
import type { Shared } from "./shared.ts";
import { unsaved } from "./windows.ts";

type Exit = "download" | "discard" | "cancel";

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
