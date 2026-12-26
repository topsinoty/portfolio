import { LitElement, html } from "lit";
import { classMap } from "lit/directives/class-map.js";
import { repeat } from "lit/directives/repeat.js";
import type { Shown } from "~/boot/display/desk";
import type { Surfaces } from "~/boot/display/surfaces";
import { Drags, keyMove } from "~/boot/display/paint";
import "~/boot/display/surface";

const hint = "Drag to move. Arrow keys move, Shift and arrows resize.";

export class WindowLayer extends LitElement {
  static override readonly properties = { surfaces: { attribute: false } };

  readonly #drags = new Drags((surface, rect) => {
    this.surfaces.request({ tag: "move", val: { surface, rect } });
  });

  declare surfaces: Surfaces;

  #state({ surface }: Shown, state: Shown["state"]) {
    this.surfaces.request({ tag: "state", val: { surface, state } });
  }

  #toggle(window: Shown) {
    this.#state(window, window.state === "maximized" ? "normal" : "maximized");
  }

  #press(window: Shown, event: PointerEvent) {
    if (this.surfaces.desk.focused !== window.surface) {
      this.surfaces.request({ tag: "focus", val: window.surface });
    }

    if (event.altKey) {
      this.#drags.begin(window, "move", event);
    }
  }

  #key(window: Shown, event: KeyboardEvent) {
    const change = keyMove(event, window.rect);

    if (!change) {
      return;
    }

    event.preventDefault();

    this.surfaces.request({ tag: "move", val: { surface: window.surface, rect: change } });
  }

  #frame(window: Shown, shown: ReadonlyArray<Shown>) {
    const { desk } = this.surfaces;
    const same = shown.filter((item) => item.title === window.title);
    const ordinal = same.indexOf(window) + 1;
    const title = ordinal > 1 ? `${window.title} ${String(ordinal)}` : window.title;
    const isMaximized = window.state === "maximized";
    const isAway = window.workspace !== desk.workspace || window.state === "minimized";

    return html`<section
      class=${classMap({
        window: true,
        focused: window.surface === desk.focused,
        maximized: isMaximized,
      })}
      data-surface=${String(window.surface)}
      aria-label=${title}
      ?hidden=${isAway}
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
              this.surfaces.request({ tag: "close", val: window.surface });
            }}
          >
            ×
          </button>
        </div>
      </header>
      <div class="window-body">
        <surface-view
          .surfaces=${this.surfaces}
          .surface=${window.surface}
          .label=${title}
        ></surface-view>
      </div>
      <div
        class="window-resize"
        aria-hidden="true"
        @pointerdown=${(event: PointerEvent) => {
          this.#drags.begin(window, "resize", event);
        }}
      ></div>
    </section>`;
  }

  async content(surface: number) {
    await this.updateComplete;

    return (
      this.querySelector<HTMLElement>(
        `[data-surface="${CSS.escape(String(surface))}"] surface-view`,
      ) ?? undefined
    );
  }

  override createRenderRoot() {
    return this;
  }

  override updated() {
    for (const { surface, rect, state, z } of this.surfaces.shown()) {
      const frame = this.querySelector<HTMLElement>(
        `[data-surface="${CSS.escape(String(surface))}"]`,
      );
      const pixels = (value: number) => (state === "maximized" ? "" : `${String(value)}px`);

      frame?.style.setProperty("z-index", String(z + 10));
      frame?.style.setProperty("inset", state === "maximized" ? "0" : "");
      frame?.style.setProperty("left", pixels(rect.x));
      frame?.style.setProperty("top", pixels(rect.y));
      frame?.style.setProperty("width", pixels(rect.w));
      frame?.style.setProperty("height", pixels(rect.h));
    }
  }

  override render() {
    const shown = this.surfaces.shown().toSorted((left, right) => left.surface - right.surface);

    return repeat(
      shown,
      (window) => window.surface,
      (window) => this.#frame(window, shown),
    );
  }
}

customElements.define("window-layer", WindowLayer);
