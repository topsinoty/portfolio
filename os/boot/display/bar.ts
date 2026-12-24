import { LitElement, html } from "lit";
import type { manager } from "@packages/wm";
import type { FsStatus } from "~/lib/runtime/filesystem";
import type { BarActions, System } from "~/boot/display/types";

const spaceNames = ["CV", "source"];

type Snapshot = ReturnType<System["snapshot"]>;

export class TaskBar extends LitElement {
  static override readonly properties = {
    desk: { attribute: false },
    snapshot: { attribute: false },
    status: { attribute: false },
    release: { attribute: false },
    canFullscreen: { attribute: false },
    actions: { attribute: false },
  };

  declare desk: manager.Desk;
  declare snapshot: Snapshot;
  declare status: FsStatus;
  declare release: string;
  declare canFullscreen: boolean;
  declare actions: BarActions;

  #space(name: string, index: number) {
    const space = index + 1;

    const message: manager.Message = {
      tag: "switch-workspace",
      val: space,
    };

    return html`<button
      type="button"
      aria-label=${`Workspace ${String(space)}, ${name}`}
      aria-pressed=${String(this.desk.workspace === space)}
      @click=${() => {
        this.actions.send(message);
      }}
    >
      ${String(space)}
    </button>`;
  }

  #tab(window: manager.WindowInfo) {
    const isFocused = this.desk.focused === window.id;

    const minimize: manager.Message = {
      tag: "set-state",
      val: {
        id: window.id,
        state: "minimized",
      },
    };

    const focus: manager.Message = {
      tag: "focus",
      val: window.id,
    };

    return html`<li>
      <button
        type="button"
        aria-label=${`${window.title}, workspace ${String(window.workspace)}`}
        aria-pressed=${String(isFocused)}
        data-state=${window.state}
        @click=${() => {
          this.actions.send(isFocused ? minimize : focus);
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
        ${this.desk.windows.map((window) => this.#tab(window))}
      </ul>
      <button
        type="button"
        class="bar-button"
        aria-label="Open a terminal"
        aria-keyshortcuts="Alt+Enter"
        @click=${actions.terminal}
      >
        Terminal
      </button>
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
