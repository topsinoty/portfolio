import { LitElement, html } from "lit";

export type JournalEntry = Readonly<{ text: string; state?: "running" | "done" | "failed" }>;

export class JournalScreen extends LitElement {
  static override readonly properties = { entries: { attribute: false } };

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

export function showJournal(status: HTMLElement) {
  const screen = new JournalScreen();
  const lines: Array<JournalEntry> = [];
  const pending: Array<JournalEntry> = [];
  const state: { running: ReadonlyArray<JournalEntry>; isOpen: boolean } = {
    running: [],
    isOpen: true,
  };

  function draw() {
    screen.entries = [...lines, ...pending, ...state.running];
  }

  draw();
  status.append(screen);

  return {
    journaled: (line: string) => {
      if (!state.isOpen) {
        return;
      }

      const at = pending.findIndex(({ text }) => text === line);

      if (at !== -1) {
        pending.splice(at, 1);
      }

      lines.push({ text: line });
      draw();
    },
    pending: (entry: JournalEntry) => {
      pending.push(entry);
      draw();
    },
    running: (label?: string) => {
      state.running = label === undefined ? [] : [{ text: `${label}…`, state: "running" }];
      draw();
    },
    finish: () => {
      state.isOpen = false;
    },
  };
}

export type Journal = ReturnType<typeof showJournal>;
