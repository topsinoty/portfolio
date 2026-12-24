import { LitElement, html } from "lit";

export class WindowSpace extends LitElement {
  static override readonly properties = {
    isPage: { attribute: false },
    isWide: { attribute: false },
    minWidth: { attribute: false },
    spoken: { attribute: false },
  };

  declare isPage: boolean;
  declare isWide: boolean;
  declare minWidth: number;
  declare spoken: string;

  override createRenderRoot() {
    return this;
  }

  override render() {
    return html`<main
        id="workspace-2"
        tabindex="-1"
        aria-labelledby="workspace-2-title"
        ?hidden=${this.isPage}
      >
        <h1 id="workspace-2-title">Windows</h1>
        <p>Press Alt+Enter for a terminal. Type open and a command to run it in a window.</p>
      </main>
      <div class="narrow-window" role="status" ?hidden=${this.isWide}>
        This window is too narrow for the system. Make it at least ${String(this.minWidth)} pixels
        wide, or choose Exit system.
      </div>
      <div class="visually-hidden" aria-live="polite">${this.spoken}</div>`;
  }
}

customElements.define("window-space", WindowSpace);
