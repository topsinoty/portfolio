import { LitElement, html } from "lit";
import type { Choice } from "~/boot/display/types";

export class ChoiceDialog extends LitElement {
  static override readonly properties = {
    message: { attribute: false },
    details: { attribute: false },
    choices: { attribute: false },
  };

  declare message: string;
  declare details: ReadonlyArray<string>;
  declare choices: ReadonlyArray<Choice<string>>;

  override createRenderRoot() {
    return this;
  }

  override render() {
    return html`<dialog class="exit-dialog">
      <p>${this.message}</p>
      ${
        this.details.length > 0
          ? html`<ul class="dialog-list">
              ${this.details.map((detail) => html`<li>${detail}</li>`)}
            </ul>`
          : ""
      }
      <form method="dialog">
        ${this.choices.map((choice) => html`<button value=${choice.value}>${choice.label}</button>`)}
      </form>
    </dialog>`;
  }
}

customElements.define("choice-dialog", ChoiceDialog);

export async function choose<T extends string>(
  message: string,
  details: ReadonlyArray<string>,
  choices: ReadonlyArray<Choice<T>>,
  fallback: T,
): Promise<T> {
  const element = new ChoiceDialog();

  element.message = message;
  element.details = details;
  element.choices = choices;
  document.body.append(element);
  await element.updateComplete;

  const dialog = element.querySelector("dialog");
  const { promise, resolve } = Promise.withResolvers<T>();

  if (!dialog) {
    element.remove();

    return fallback;
  }

  dialog.addEventListener("close", () => {
    const picked = choices.find((choice) => choice.value === dialog.returnValue);

    element.remove();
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
