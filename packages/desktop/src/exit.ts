import type { Shared } from "./shared.ts";
import { unsaved } from "./windows.ts";

type Choice = "download" | "discard" | "cancel";

const choices: ReadonlyArray<readonly [Choice, string]> = [
  ["download", "Download and exit"],
  ["discard", "Exit without saving"],
  ["cancel", "Keep working"],
];

function download(path: string, text: string) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));

  link.href = url;
  link.download = path.split("/").at(-1) ?? "file.txt";
  link.click();
  URL.revokeObjectURL(url);
}

async function confirmExit(count: number): Promise<Choice> {
  const dialog = document.createElement("dialog");
  const text = document.createElement("p");
  const form = document.createElement("form");
  const noun = count === 1 ? "file has" : "files have";

  dialog.className = "exit-dialog";
  form.method = "dialog";
  text.textContent = `${String(count)} open ${noun} unsaved changes.`;

  for (const [value, label] of choices) {
    const choice = document.createElement("button");

    choice.value = value;
    choice.textContent = label;
    form.append(choice);
  }

  dialog.append(text, form);
  document.body.append(dialog);

  const { promise, resolve } = Promise.withResolvers<Choice>();

  dialog.addEventListener("close", () => {
    const value = choices.find(([name]) => name === dialog.returnValue)?.[0] ?? "cancel";

    dialog.remove();
    resolve(value);
  });

  dialog.showModal();

  return promise;
}

export async function requestExit(shared: Shared) {
  const pending = unsaved(shared);
  const choice = pending.length > 0 ? await confirmExit(pending.length) : "discard";

  if (choice === "cancel") {
    return;
  }

  if (choice === "download") {
    for (const item of pending) {
      download(item.path, item.text);
    }
  }

  await shared.options.exit();
}
