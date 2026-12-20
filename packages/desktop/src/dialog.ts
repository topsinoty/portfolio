export interface Choice<T extends string> {
  readonly value: T;
  readonly label: string;
}

export async function choose<T extends string>(
  message: string,
  details: ReadonlyArray<string>,
  choices: ReadonlyArray<Choice<T>>,
  fallback: T,
): Promise<T> {
  const dialog = document.createElement("dialog");
  const text = document.createElement("p");
  const form = document.createElement("form");

  dialog.className = "exit-dialog";
  form.method = "dialog";
  text.textContent = message;
  dialog.append(text);

  if (details.length > 0) {
    const list = document.createElement("ul");

    list.className = "dialog-list";

    for (const detail of details) {
      const item = document.createElement("li");

      item.textContent = detail;
      list.append(item);
    }

    dialog.append(list);
  }

  for (const choice of choices) {
    const button = document.createElement("button");

    button.value = choice.value;
    button.textContent = choice.label;
    form.append(button);
  }

  dialog.append(form);
  document.body.append(dialog);

  const { promise, resolve } = Promise.withResolvers<T>();

  dialog.addEventListener("close", () => {
    const picked = choices.find((choice) => choice.value === dialog.returnValue);

    dialog.remove();
    resolve(picked?.value ?? fallback);
  });

  dialog.showModal();

  return promise;
}

export function download(name: string, bytes: Uint8Array<ArrayBuffer> | string, type: string) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(new Blob([bytes], { type }));

  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
