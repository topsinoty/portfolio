import { LitElement, html } from "lit";
import { classMap } from "lit/directives/class-map.js";
import { repeat } from "lit/directives/repeat.js";
import { styleMap } from "lit/directives/style-map.js";
import type { manager } from "@modules/window@1";
import { Drags, keyMove } from "~/boot/display/paint";

const hint = "Drag to move. Arrow keys move, Shift and arrows resize.";

export class WindowLayer extends LitElement {
  static override readonly properties = {
    desk: { attribute: false },
    isAlive: { attribute: false },
    send: { attribute: false },
  };

  readonly #known = new Map<number, manager.WindowInfo>();
  readonly #drags = new Drags((message) => {
    this.send(message);
  });

  declare desk: manager.Desk;
  declare isAlive: (pid: number) => boolean;
  declare send: (message: manager.Message) => void;

  #state(window: manager.WindowInfo, state: manager.WindowState) {
    this.send({ tag: "set-state", val: { id: window.id, state } });
  }

  #toggle(window: manager.WindowInfo) {
    this.#state(window, window.state === "maximized" ? "normal" : "maximized");
  }

  #press(window: manager.WindowInfo, event: PointerEvent) {
    if (this.desk.focused !== window.id) {
      this.send({ tag: "focus", val: window.id });
    }

    if (event.altKey) {
      this.#drags.begin(window, "move", event);
    }
  }

  #key(window: manager.WindowInfo, event: KeyboardEvent) {
    const change = keyMove(event, window.rect);

    if (!change) {
      return;
    }

    event.preventDefault();

    this.send({ tag: "move", val: { id: window.id, rect: change } });
  }

  #frame(window: manager.WindowInfo, isListed: boolean) {
    const { rect } = window;
    const same = this.desk.windows.filter((item) => item.title === window.title);
    const ordinal = same.indexOf(window) + 1;
    const title = ordinal > 1 ? `${window.title} ${String(ordinal)}` : window.title;
    const isMaximized = window.state === "maximized";
    const isAway = window.workspace !== this.desk.workspace || window.state === "minimized";

    const place = isMaximized
      ? { inset: "0" }
      : {
          left: `${String(rect.x)}px`,
          top: `${String(rect.y)}px`,
          width: `${String(rect.w)}px`,
          height: `${String(rect.h)}px`,
        };

    return html`<section
      class=${classMap({
        window: true,
        focused: window.id === this.desk.focused,
        maximized: isMaximized,
      })}
      style=${styleMap({ zIndex: String(window.z + 10), ...place })}
      data-pid=${String(window.pid)}
      aria-label=${title}
      ?hidden=${!isListed || isAway}
      @pointerdown=${{
        handleEvent: (event: PointerEvent) => {
          this.#press(window, event);
        },
        capture: true,
      }}
      @pointermove=${(event: PointerEvent) => {
        this.#drags.move(event);
      }}
      @pointerup=${this.#drags.finish}
      @pointercancel=${this.#drags.finish}
    >
      <header class="window-bar">
        <h2
          tabindex="0"
          title=${hint}
          @pointerdown=${(event: PointerEvent) => {
            this.#drags.begin(window, "move", event);
          }}
          @dblclick=${() => {
            this.#toggle(window);
          }}
          @keydown=${(event: KeyboardEvent) => {
            this.#key(window, event);
          }}
        >
          ${title}
        </h2>
        <div class="window-controls">
          <button
            type="button"
            aria-label=${`Minimize ${title}`}
            @click=${() => {
              this.#state(window, "minimized");
            }}
          >
            –
          </button>
          <button
            type="button"
            aria-label=${`${isMaximized ? "Restore" : "Maximize"} ${title}`}
            @click=${() => {
              this.#toggle(window);
            }}
          >
            ${isMaximized ? "❐" : "□"}
          </button>
          <button
            type="button"
            aria-label=${`Close ${title}`}
            @click=${() => {
              this.send({ tag: "close", val: window.id });
            }}
          >
            ×
          </button>
        </div>
      </header>
      <div class="window-body"></div>
      <div
        class="window-resize"
        aria-hidden="true"
        @pointerdown=${(event: PointerEvent) => {
          this.#drags.begin(window, "resize", event);
        }}
      ></div>
    </section>`;
  }

  async content(pid: number) {
    await this.updateComplete;

    return (
      this.querySelector<HTMLElement>(`[data-pid="${CSS.escape(String(pid))}"] > .window-body`) ??
      undefined
    );
  }

  override createRenderRoot() {
    return this;
  }

  override willUpdate() {
    const listed = new Set(this.desk.windows.map((item) => item.pid));

    for (const window of this.desk.windows) {
      this.#known.set(window.pid, window);
    }

    for (const pid of this.#known.keys()) {
      if (!listed.has(pid) && !this.isAlive(pid)) {
        this.#known.delete(pid);
      }
    }
  }

  override render() {
    const listed = new Set(this.desk.windows.map((item) => item.pid));

    const windows = this.#known
      .values()
      .toArray()
      .toSorted((left, right) => left.pid - right.pid);

    return repeat(
      windows,
      (window) => window.pid,
      (window) => this.#frame(window, listed.has(window.pid)),
    );
  }
}

customElements.define("window-layer", WindowLayer);
