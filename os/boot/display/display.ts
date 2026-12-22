import type { Display, DisplayOptions, Shared } from "~/boot/display/types";
import { mountWindows } from "~/boot/display/frames";
import { mountBar } from "~/boot/display/bar";
import { choose, download } from "~/boot/display/dialog";
import { exitWhenIdle, requestExit } from "~/boot/display/exit";
import { shortcuts } from "~/boot/display/keys";
import { createPreviewState, nextPreview, showPreview, startPreview } from "~/boot/display/preview";
import { pick } from "~/boot/display/pick";
import { navigateSite } from "~/boot/display/site";
import { attempt, forget, keepFocus } from "~/boot/display/shared";
import {
  openEditor,
  openTerminal,
  showEditor,
  showTerminal,
  unsaved,
} from "~/boot/display/windows";

function division(className: string) {
  const created = document.createElement("div");

  created.className = className;

  return created;
}

function sourceSpace() {
  const section = document.createElement("main");
  const heading = document.createElement("h1");
  const text = document.createElement("p");

  section.id = "workspace-2";
  section.tabIndex = -1;
  section.setAttribute("aria-labelledby", "workspace-2-title");
  heading.id = "workspace-2-title";
  heading.textContent = "Source";

  text.textContent =
    "The editor opens here. Type open and a path in a terminal, or press Alt+Space to find a file.";

  section.append(heading, text);

  return section;
}

function narrowNotice(notice: HTMLElement, width: number, isWide: boolean) {
  notice.hidden = isWide;
  notice.textContent = `This window is too narrow for the system. Make it at least ${String(width)} pixels wide, or choose Exit system.`;
}

export function createDisplay(options: DisplayOptions): Display {
  const { system, fs, page } = options;
  const layer = division("display-layer");
  const space = sourceSpace();
  const live = division("visually-hidden");
  const narrow = division("narrow-window");

  live.setAttribute("aria-live", "polite");
  narrow.setAttribute("role", "status");
  page.bar.before(space, layer, narrow, live);
  document.documentElement.dataset["system"] = "running";

  const wm = options.windows;

  const area = new ResizeObserver(() => {
    wm.send({
      resize: {
        area: {
          width: layer.clientWidth,
          height: layer.clientHeight,
        },
      },
    });
  });

  area.observe(layer);

  const isAlive = (pid: number) => system.snapshot().processes.some((item) => item.pid === pid);

  const shared: Shared = {
    options,
    wm,
    isAlive,
    windows: mountWindows(layer, wm, isAlive),
    opened: new Map(),
    announce(text) {
      live.textContent = text;
    },
    preview: createPreviewState(),
    terminals: new Map(),
  };

  const bar = mountBar(
    page.tasks,
    {
      wm,
      system,
      release: options.release,
      status: () => fs.status(),
    },
    {
      terminal: attempt(shared, openTerminal),
      search: attempt(shared, async () => wm.exec("picker", [])),
      exit: attempt(shared, requestExit),
      fullscreen: () => void document.documentElement.requestFullscreen().catch(() => undefined),
    },
  );

  function showSpace() {
    const { workspace, page: pinned } = wm.desk();
    const isPage = workspace === pinned;

    page.main.hidden = !isPage;
    space.hidden = isPage;
  }

  const query = () => matchMedia(`(min-width: ${String(wm.desk().minWidth)}px)`);
  let size = query();

  function fit() {
    narrowNotice(narrow, wm.desk().minWidth, size.matches);
  }

  function refit() {
    if (size.media === query().media) {
      return;
    }

    size.removeEventListener("change", fit);
    size = query();
    size.addEventListener("change", fit);
    fit();
  }

  const stopWm = wm.subscribe(() => {
    forget(shared);
    keepFocus(shared);
    showSpace();
    refit();
    bar.render();
  });

  const stopKernel = system.subscribe(() => {
    shared.windows.refresh();
    forget(shared);
    bar.render();
  });

  const keys = shortcuts(shared);
  const stopSite = navigateSite(page, options.release, shared.announce);

  document.addEventListener("keydown", keys, { capture: true });
  const stopIdle = exitWhenIdle(shared);

  size.addEventListener("change", fit);
  fit();
  showSpace();

  return {
    choose,
    download,
    openTerminal: async (line) => openTerminal(shared, line),
    openEditor: async (path, line) => openEditor(shared, path, line),
    pick: async (request, filter) =>
      pick(document.body, {
        ...request,
        picker: { filter },
      }),
    announce: shared.announce,
    unsaved: () => unsaved(shared),
    showTerminal: async (pid, port) => showTerminal(shared, pid, port),
    async showWindow(name, pid, parameters) {
      await (name === "preview" ? startPreview(shared, pid) : showEditor(shared, pid, parameters));
    },
    nextPreview: () => nextPreview(shared),
    showPreview: async (generation, files) => showPreview(shared, generation, files),
    dispose() {
      document.removeEventListener("keydown", keys, { capture: true });
      size.removeEventListener("change", fit);
      stopIdle();
      stopWm();
      stopKernel();
      stopSite();
      area.disconnect();

      for (const item of shared.opened.values()) {
        item.cleanup();
      }

      shared.opened.clear();
      shared.windows.dispose();
      bar.dispose();
      page.main.hidden = false;

      for (const part of [layer, space, narrow, live]) {
        part.remove();
      }

      delete document.documentElement.dataset["system"];
    },
  };
}
