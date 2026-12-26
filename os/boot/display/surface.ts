import { LitElement, html } from "lit";
import type { Line } from "~/boot/display/desk";
import type { Surfaces } from "~/boot/display/surfaces";

const announceMs = 700;

const named = new Set([
  "Enter",
  "Backspace",
  "Tab",
  "Escape",
  "ArrowUp",
  "ArrowDown",
  "ArrowRight",
  "ArrowLeft",
  "Home",
  "End",
  "Delete",
]);

function spans(runs: Line["before"]) {
  return runs.map(({ text, style }) => html`<span class=${style}>${text}</span>`);
}

function cells(line: Line) {
  const cursor =
    line.cursor === undefined ? [] : [html`<span class="cursor">${line.cursor}</span>`];

  return [...spans(line.before), ...cursor, ...spans(line.after)];
}

function isTyped(event: KeyboardEvent) {
  const letter = event.key.toLowerCase();
  const isCopy = letter === "c" && (getSelection()?.toString() ?? "").length > 0;
  const isBrowser = event.metaKey || event.altKey || (event.ctrlKey && (letter === "v" || isCopy));

  return !isBrowser && (event.key.length === 1 || named.has(event.key));
}

export class SurfaceView extends LitElement {
  static override readonly properties = {
    surfaces: { attribute: false },
    surface: { attribute: false },
    label: { attribute: false },
  };

  readonly #observer = new ResizeObserver(() => {
    this.fit();
  });

  #spoken = "";
  #timer: ReturnType<typeof setTimeout> | undefined;
  #isAtBottom = true;
  #stop: () => void = () => undefined;

  declare surfaces: Surfaces;
  declare surface: number;
  declare label: string;

  #output() {
    return this.querySelector<HTMLElement>(".tty") ?? undefined;
  }

  #announce() {
    clearTimeout(this.#timer);

    this.#timer = setTimeout(() => {
      const last = this.surfaces
        .lines(this.surface)
        .slice(-3)
        .map((line) => spoken(line));

      this.#spoken = last.join(" ").trim();
      this.requestUpdate();
    }, announceMs);
  }

  #keydown(event: KeyboardEvent) {
    if (!isTyped(event)) {
      return;
    }

    event.preventDefault();

    const { key, ctrlKey: ctrl, altKey: alt, metaKey: meta, shiftKey: shift } = event;

    this.surfaces.input(this.surface, {
      tag: "key",
      val: { surface: this.surface, key: { key, ctrl, alt, meta, shift } },
    });
  }

  #paste(event: ClipboardEvent) {
    event.preventDefault();

    const text = event.clipboardData?.getData("text/plain") ?? "";

    this.surfaces.input(this.surface, { tag: "paste", val: { surface: this.surface, text } });
  }

  fit() {
    const output = this.#output();
    const measure = this.querySelector(".tty-measure")?.getBoundingClientRect();

    if (!output || !measure || measure.width <= 0 || measure.height <= 0) {
      return;
    }

    const size = {
      columns: Math.max(Math.floor(output.clientWidth / measure.width), 20),
      rows: Math.max(Math.floor(output.clientHeight / measure.height), 4),
    };

    this.surfaces.input(this.surface, { tag: "resize", val: { surface: this.surface, size } });
  }

  override focus(options?: FocusOptions) {
    this.#output()?.focus(options);
  }

  override connectedCallback() {
    super.connectedCallback();

    this.#stop = this.surfaces.drawn.add((surface) => {
      if (surface !== this.surface) {
        return;
      }

      this.#announce();
      this.requestUpdate();
    });
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.#stop();
    this.#observer.disconnect();
    clearTimeout(this.#timer);
  }

  override createRenderRoot() {
    return this;
  }

  override willUpdate() {
    const output = this.#output();

    this.#isAtBottom = !output || output.scrollHeight - output.scrollTop - output.clientHeight < 4;
  }

  override updated() {
    const output = this.#output();

    if (!output) {
      return;
    }

    this.#observer.observe(output);

    if (this.#isAtBottom) {
      output.scrollTop = output.scrollHeight;
    }
  }

  override render() {
    return html`<div
        class="tty"
        tabindex="0"
        role="textbox"
        aria-label=${this.label}
        aria-multiline="true"
        aria-readonly="false"
        @keydown=${(event: KeyboardEvent) => {
          this.#keydown(event);
        }}
        @paste=${(event: ClipboardEvent) => {
          this.#paste(event);
        }}
      >
        ${this.surfaces.lines(this.surface).map((line) => html`<div class="tty-line">${cells(line)}</div>`)}
      </div>
      <div class="visually-hidden" aria-live="polite">${this.#spoken}</div>
      <span class="tty-measure" aria-hidden="true">M</span>`;
  }
}

function spoken(line: Line) {
  return [...line.before, ...line.after].map(({ text }) => text).join("");
}

customElements.define("surface-view", SurfaceView);
