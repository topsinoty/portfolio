import type { FsStatus } from "../../fs/src/index.ts";
import type { Kernel } from "../../kernel/src/index.ts";
import type { WindowManager } from "../../wm/src/index.ts";

export interface BarActions {
  readonly terminal: () => void;
  readonly search: () => void;
  readonly exit: () => void;
  readonly fullscreen: () => void;
}
export interface Bar {
  render(): void;
  dispose(): void;
}
interface BarParts {
  readonly spaces: HTMLElement;
  readonly tabs: HTMLElement;
  readonly storage: HTMLElement;
  readonly details: HTMLElement;
  readonly full: HTMLButtonElement;
}
interface BarSources {
  readonly wm: WindowManager;
  readonly kernel: Kernel;
  readonly release: string;
  readonly status: () => FsStatus;
}

const spaceNames = ["CV", "source"];
const pressed = "aria-pressed";
const ariaLabel = "aria-label";

function button(text: string, label: string, action: () => void) {
  const element = document.createElement("button");

  element.type = "button";
  element.textContent = text;
  element.setAttribute(ariaLabel, label);
  element.addEventListener("click", action);

  return element;
}

export function storageText(status: FsStatus): string {
  if (status.readOnly) {
    return `Storage ${status.backend}, read only`;
  }

  return status.backend === "memory" ? "Memory only" : `Storage ${status.backend}`;
}

function row(list: HTMLElement, term: string, value: string) {
  const name = document.createElement("dt");
  const detail = document.createElement("dd");

  name.textContent = term;
  detail.textContent = value;
  list.append(name, detail);
}

function renderSpaces(parts: BarParts, sources: BarSources) {
  const buttons = spaceNames.map((name, index) => {
    const space = index + 1;

    const element = button(String(space), `Workspace ${String(space)}, ${name}`, () => {
      sources.wm.switchWorkspace(space);
    });

    element.setAttribute(pressed, String(sources.wm.workspace() === space));

    return element;
  });

  parts.spaces.replaceChildren(...buttons);
}

function renderTabs(parts: BarParts, sources: BarSources) {
  const { wm } = sources;

  const items = wm.list().map((window) => {
    const item = document.createElement("li");
    const isFocused = wm.focused() === window.id;

    const element = button(
      window.title,
      `${window.title}, workspace ${String(window.workspace)}`,
      () => {
        if (isFocused) {
          wm.setState(window.id, "minimized");
        } else {
          wm.focus(window.id);
        }
      },
    );

    element.setAttribute(pressed, String(isFocused));
    element.dataset["state"] = window.state;
    item.append(element);

    return item;
  });

  parts.tabs.replaceChildren(...items);
}

function renderDetails(parts: BarParts, sources: BarSources) {
  const { kernel, release, status } = sources;
  const list = document.createElement("dl");
  const fs = status();
  const state = kernel.snapshot();
  const running = state.processes.map((item) => `${item.name} (${String(item.pid)})`);
  const devices = state.devices.filter((item) => item.pids.length > 0).map((item) => item.name);

  row(list, "Release", release);
  row(list, "Storage", storageText(fs));
  row(list, "Saved revision", String(fs.revision));
  row(list, "Processes", running.join(", ") || "None");
  row(list, "Devices in use", devices.join(", ") || "None");
  parts.details.replaceChildren(list);
}

export function mountBar(host: HTMLElement, sources: BarSources, actions: BarActions): Bar {
  const spaces = document.createElement("div");
  const tabs = document.createElement("ul");
  const storage = document.createElement("span");
  const panel = document.createElement("details");
  const summary = document.createElement("summary");
  const details = document.createElement("div");
  const release = document.createElement("span");
  const full = button("Full screen", "Full screen", actions.fullscreen);

  spaces.className = "workspaces";
  spaces.setAttribute("role", "group");
  spaces.setAttribute(ariaLabel, "Workspaces");
  tabs.className = "window-tabs";
  tabs.setAttribute(ariaLabel, "Windows");
  storage.className = "bar-fact";
  release.className = "bar-fact";
  release.textContent = sources.release.slice(0, 8);
  release.title = `Release ${sources.release}`;
  summary.textContent = "Details";
  panel.className = "system-details";
  panel.append(summary, details);

  const terminal = button("Terminal", "Open a terminal", actions.terminal);
  const search = button("Search", "Search apps, commands and files", actions.search);
  const exit = button("Exit system", "Exit system", actions.exit);

  terminal.setAttribute("aria-keyshortcuts", "Alt+Enter");
  search.setAttribute("aria-keyshortcuts", "Alt+Space");
  exit.className = "bar-button exit-system";

  for (const item of [terminal, search, full]) {
    item.className = "bar-button";
  }

  host.append(spaces, tabs, search, terminal, storage, release, panel, full, exit);

  const parts = {
    spaces,
    tabs,
    storage,
    details,
    full,
  };

  function render() {
    renderSpaces(parts, sources);
    renderTabs(parts, sources);
    storage.textContent = storageText(sources.status());
    full.hidden = document.fullscreenElement !== null || !document.fullscreenEnabled;

    if (panel.open) {
      renderDetails(parts, sources);
    }
  }

  panel.addEventListener("toggle", render);
  document.addEventListener("fullscreenchange", render);
  render();

  return {
    render,
    dispose() {
      document.removeEventListener("fullscreenchange", render);
      host.replaceChildren();
    },
  };
}
