import { LitElement, html } from "lit";
import type { Desk, Shown } from "~/boot/display/desk";
import type { FsStatus } from "~/lib/runtime/filesystem";
import type { BarActions, System } from "~/boot/display/types";

const spaceNames = ["CV", "source"];

type Snapshot = ReturnType<System["snapshot"]>;

export class TaskBar extends LitElement {
  static override readonly properties = {
    desk: { attribute: false },
    windows: { attribute: false },
    snapshot: { attribute: false },
    status: { attribute: false },
    release: { attribute: false },
    canFullscreen: { attribute: false },
    actions: { attribute: false },
  };

  declare desk: Desk;
  declare windows: ReadonlyArray<Shown>;
  declare snapshot: Snapshot;
  declare status: FsStatus;
  declare release: string;
  declare canFullscreen: boolean;
  declare actions: BarActions;

  #space(name: string, index: number) {
    const space = index + 1;

    return html`<button
      type="button"
      aria-label=${`Workspace ${String(space)}, ${name}`}
      aria-pressed=${this.desk.workspace === space}
      @click=${() => {
        this.actions.request({ tag: "workspace", val: space });
      }}
    >
      ${String(space)}
    </button>`;
  }

  #tab(window: Shown) {
    const { surface } = window;
    const isFocused = this.desk.focused === surface;

    return html`<li>
      <button
        type="button"
        aria-label=${`${window.title}, workspace ${String(window.workspace)}`}
        aria-pressed=${isFocused}
        data-state=${window.state}
        @click=${() => {
          this.actions.request(
            isFocused
              ? { tag: "state", val: { surface, state: "minimized" } }
              : { tag: "focus", val: surface },
          );
        }}
      >
        ${window.title}
      </button>
    </li>`;
  }

  #details() {
    const { processes, devices } = this.snapshot;
    const running = processes.map((item) => `${item.name} (${String(item.pid)})`);
    const used = devices.filter((item) => item.pids.length > 0).map((item) => item.name);

    const rows = [
      ["Release", this.release],
      ["Storage", this.status.label ?? ""],
      ["Saved revision", String(this.status.revision)],
      ["Processes", running.join(", ") || "None"],
      ["Devices in use", used.join(", ") || "None"],
    ];

    return html`<dl>
      ${rows.map(
        ([term, value]) =>
          html`<dt>${term}</dt>
            <dd>${value}</dd>`,
      )}
    </dl>`;
  }

  override createRenderRoot() {
    return this;
  }

  override render() {
    const { actions } = this;

    return html`<div class="workspaces" role="group" aria-label="Workspaces">
        ${spaceNames.map((name, index) => this.#space(name, index))}
      </div>
      <ul class="window-tabs" aria-label="Windows">
        ${this.windows.map((window) => this.#tab(window))}
      </ul>
      ${this.desk.actions.map(
        ({ name, label }) =>
          html`<button
            type="button"
            class="bar-button"
            @click=${() => {
              actions.request({ tag: "action", val: name });
            }}
          >
            ${label}
          </button>`,
      )}
      <span class="bar-fact">${this.status.label ?? ""}</span>
      <span class="bar-fact" title=${`Release ${this.release}`}>${this.release.slice(0, 8)}</span>
      <details class="system-details">
        <summary>Details</summary>
        <div>${this.#details()}</div>
      </details>
      <button
        type="button"
        class="bar-button"
        aria-label="Full screen"
        ?hidden=${!this.canFullscreen}
        @click=${actions.fullscreen}
      >
        Full screen
      </button>
      <button
        type="button"
        class="bar-button exit-system"
        aria-label="Exit system"
        @click=${actions.exit}
      >
        Exit system
      </button>`;
  }
}

customElements.define("task-bar", TaskBar);
