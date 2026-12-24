import { LitElement, html } from "lit";
import type { tty } from "@packages/tty";
import type { TerminalDisplay } from "~/boot/display/terminal";

const announceMs = 700;

function spans(runs: ReadonlyArray<tty.Run>) {
  return runs.map(({ text, style }) => html`<span class=${style}>${text}</span>`);
}

function cells(line: Omit<tty.Line, "index">) {
  const cursor =
    line.cursor === undefined ? [] : [html`<span class="cursor">${line.cursor}</span>`];

  return [...spans(line.before), ...cursor, ...spans(line.after)];
}

export class TerminalView extends LitElement {
  static override readonly properties = {
    tty: { attribute: false },
    label: { attribute: false },
  };

  readonly #lines: Array<Omit<tty.Line, "index">> = [];
  readonly #observer = new ResizeObserver(() => {
    this.fit();
  });

  #frame = 0;
  #pending = "";
  #spoken = "";
  #timer: ReturnType<typeof setTimeout> | undefined;
  #isWaiting = false;
  #isAtBottom = true;
  #stop: () => void = () => undefined;

  declare tty: TerminalDisplay;
  declare label: string;

  #output() {
    return this.querySelector<HTMLElement>(".tty") ?? undefined;
  }

  #draw() {
    this.#frame = 0;
    const update = this.tty.draw();

    if (!update) {
      return;
    }

    this.#lines.splice(0, update.dropped);

    while (this.#lines.length < update.total) {
      this.#lines.push({
        before: [],
        after: [],
      });
    }

    for (const { index, ...line } of update.lines) {
      this.#lines[index] = line;
    }

    this.requestUpdate();
  }

  #announce(text: string) {
    this.#pending += text;

    if (this.#isWaiting) {
      return;
    }

    this.#isWaiting = true;

    this.#timer = setTimeout(() => {
      this.#isWaiting = false;
      this.#spoken = this.#pending.trim().split("\n").slice(-3).join(" ");
      this.#pending = "";
      this.requestUpdate();
    }, announceMs);
  }

  #keydown(event: KeyboardEvent) {
    const selection = getSelection()?.toString() ?? "";

    if (this.tty.key(event, selection.length > 0)) {
      event.preventDefault();
    }
  }

  #paste(event: ClipboardEvent) {
    event.preventDefault();
    this.tty.paste(event.clipboardData?.getData("text/plain") ?? "");
  }

  fit() {
    const output = this.#output();
    const measure = this.querySelector(".tty-measure")?.getBoundingClientRect();

    if (output && measure && measure.width > 0 && measure.height > 0) {
      this.tty.resize(
        Math.max(Math.floor(output.clientWidth / measure.width), 20),
        Math.max(Math.floor(output.clientHeight / measure.height), 4),
      );
    }
  }

  override focus(options?: FocusOptions) {
    this.#output()?.focus(options);
  }

  override connectedCallback() {
    super.connectedCallback();

    this.#stop = this.tty.onChange((text) => {
      this.#frame ||= requestAnimationFrame(() => {
        this.#draw();
      });

      this.#announce(text);
    });

    this.#draw();
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.#stop();
    this.#observer.disconnect();
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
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
        ${this.#lines.map((line) => html`<div class="tty-line">${cells(line)}</div>`)}
      </div>
      <div class="visually-hidden" aria-live="polite">${this.#spoken}</div>
      <span class="tty-measure" aria-hidden="true">M</span>`;
  }
}

customElements.define("terminal-view", TerminalView);
