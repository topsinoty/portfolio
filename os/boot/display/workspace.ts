import { LitElement, html } from "lit";

export class CvWorkspace extends LitElement {
  static override readonly properties = {
    content: { attribute: false },
  };

  declare content: ReadonlyArray<Node>;

  override createRenderRoot() {
    return this;
  }

  override render() {
    return html`${this.content}`;
  }
}

customElements.define("cv-workspace", CvWorkspace);
