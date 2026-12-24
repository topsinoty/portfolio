import { LitElement, html } from "lit";

export type JournalEntry = Readonly<{
  text: string;
  state?: "running" | "done" | "failed";
}>;

export class JournalScreen extends LitElement {
  static override readonly properties = {
    entries: { attribute: false },
  };

  declare entries: ReadonlyArray<JournalEntry>;

  override createRenderRoot() {
    return this;
  }

  override render() {
    return html`<ol class="boot-steps journal-screen">
      ${this.entries.map((entry) => html`<li data-state=${entry.state ?? "line"}>${entry.text}</li>`)}
    </ol>`;
  }
}

customElements.define("journal-screen", JournalScreen);
