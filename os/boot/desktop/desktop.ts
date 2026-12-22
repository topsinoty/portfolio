import type { Desktop, DesktopOptions, Shared } from "~/boot/desktop/types";
import { mountWindows } from "~/boot/desktop/frames";
import { mountBar } from "~/boot/desktop/bar";
import { choose, download } from "~/boot/desktop/dialog";
import { exitWhenIdle, requestExit } from "~/boot/desktop/exit";
import { shortcuts } from "~/boot/desktop/keys";
import { createPreviewState, nextPreview, showPreview, startPreview } from "~/boot/desktop/preview";
import { pickApps, pickFiles, search } from "~/boot/desktop/search";
import { connectDesktop } from "~/boot/desktop/logic";
import { navigateSite } from "~/boot/desktop/site";
import { attempt, forget, home } from "~/boot/desktop/shared";
import {
  openEditor,
  openTerminal,
  showEditor,
  showTerminal,
  unsaved,
} from "~/boot/desktop/windows";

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

export async function createDesktop(options: DesktopOptions): Promise<Desktop> {
  const { system, fs, page } = options;
  const logic = connectDesktop(fs, home);
  const loaded = await logic.load();
  const layer = division("desktop-layer");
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
  wm.send({ configure: { gap: loaded.wm.gap } });

  const shared: Shared = {
    options,
    wm,
    logic,
    windows: mountWindows(layer, wm),
    opened: new Map(),
    settings: {
      wm: loaded.wm,
      picker: loaded.picker,
    },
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
      storageText: (status) => logic.storageText(status.backend, status.readOnly),
    },
    {
      terminal: attempt(shared, openTerminal),
      search: attempt(shared, search),
      exit: attempt(shared, requestExit),
      fullscreen: () => void document.documentElement.requestFullscreen().catch(() => undefined),
    },
  );

  function showSpace() {
    const isSource = wm.desk().workspace === 2;

    page.main.hidden = isSource;
    space.hidden = !isSource;
  }

  const stopWm = wm.subscribe(() => {
    forget(shared);
    showSpace();
    bar.render();
  });

  const stopKernel = system.subscribe(() => {
    bar.render();
  });

  const keys = shortcuts(shared);
  const stopSite = navigateSite(page, options.release, shared.announce);
  const query = () => matchMedia(`(min-width: ${String(shared.settings.wm.min_width)}px)`);
  let size = query();

  function fit() {
    narrowNotice(narrow, shared.settings.wm.min_width, size.matches);
  }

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
    pickFiles: async (start, isMultiple) => pickFiles(shared, start, isMultiple),
    pickApps: async () => pickApps(shared),
    search: async () => search(shared),
    announce: shared.announce,
    unsaved: () => unsaved(shared),
    showTerminal: async (pid, port) => showTerminal(shared, pid, port),
    async showWindow(name, pid, parameters) {
      await (name === "preview" ? startPreview(shared, pid) : showEditor(shared, pid, parameters));
    },
    nextPreview: () => nextPreview(shared),
    showPreview: async (generation, files) => showPreview(shared, generation, files),
    async reload() {
      const next = await logic.load();

      shared.settings.wm = next.wm;
      shared.settings.picker = next.picker;
      wm.send({ configure: { gap: next.wm.gap } });
      size.removeEventListener("change", fit);
      size = query();
      size.addEventListener("change", fit);
      fit();

      return next.problems[0];
    },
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
