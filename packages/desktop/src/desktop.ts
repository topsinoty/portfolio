import type { Registration } from "../../kernel/src/index.ts";
import { createWindowManager, mountWindows } from "../../wm/src/index.ts";
import { mountBar } from "./bar.ts";
import { choose, download } from "./dialog.ts";
import { requestExit } from "./exit.ts";
import { shortcuts } from "./keys.ts";
import { createPreviewState, nextPreview, previewRegistration, showPreview } from "./preview.ts";
import { pickApps, pickFiles, search } from "./search.ts";
import { loadPicker, loadWm } from "./settings.ts";
import { closed, type DesktopOptions, type Shared } from "./shared.ts";
import { editorRegistration, openEditor, openTerminal, unsaved } from "./windows.ts";

export interface Desktop {
  openTerminal(line?: string): Promise<number | undefined>;
  openEditor(path: string, line?: number): Promise<void>;
  pickFiles(start?: string, isMultiple?: boolean): Promise<ReadonlyArray<string>>;
  pickApps(): Promise<ReadonlyArray<string>>;
  search(): Promise<void>;
  reload(): Promise<string | undefined>;
  announce(text: string): void;
  choose: typeof choose;
  download: typeof download;
  unsaved(): ReadonlyArray<{ readonly path: string; readonly text: string }>;
  editorRegistration(): Registration;
  previewRegistration(): Registration;
  nextPreview(): { readonly generation: number; readonly base: string };
  showPreview(
    generation: number,
    files: ReadonlyMap<string, Uint8Array>,
  ): Promise<string | undefined>;
  dispose(): void;
}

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
  const { kernel, fs, page } = options;
  const wmLoaded = await loadWm(fs);
  const pickerLoaded = await loadPicker(fs);
  const layer = division("desktop-layer");
  const space = sourceSpace();
  const live = division("visually-hidden");
  const narrow = division("narrow-window");

  live.setAttribute("aria-live", "polite");
  narrow.setAttribute("role", "status");
  page.bar.before(space, layer, narrow, live);
  document.documentElement.dataset["system"] = "running";

  const wm = createWindowManager({
    gap: wmLoaded.value.gap,
    area: () => ({
      width: layer.clientWidth,
      height: layer.clientHeight,
    }),
    stop(pid) {
      void kernel.kill(pid);
    },
  });

  const shared: Shared = {
    options,
    wm,
    windows: mountWindows(layer, wm),
    opened: new Map(),
    settings: {
      wm: wmLoaded.value,
      picker: pickerLoaded.value,
    },
    announce(text) {
      live.textContent = text;
    },
    preview: createPreviewState(),
  };

  const bar = mountBar(
    page.tasks,
    {
      wm,
      kernel,
      release: options.release,
      status: () => fs.status(),
    },
    {
      terminal: () => void openTerminal(shared),
      search: () => void search(shared),
      exit: () => void requestExit(shared),
      fullscreen: () => void document.documentElement.requestFullscreen().catch(() => undefined),
    },
  );

  function showSpace() {
    const isSource = wm.workspace() === 2;

    page.main.hidden = isSource;
    space.hidden = !isSource;
  }

  const stopWm = wm.subscribe(() => {
    showSpace();
    bar.render();
  });

  const stopKernel = kernel.subscribe((event) => {
    if (event.kind === "exited") {
      closed(shared, event.pid);
    }

    bar.render();
  });

  const keys = shortcuts(shared);
  const query = () => matchMedia(`(min-width: ${String(shared.settings.wm.min_width)}px)`);
  let size = query();

  function fit() {
    narrowNotice(narrow, shared.settings.wm.min_width, size.matches);
  }

  document.addEventListener("keydown", keys, { capture: true });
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
    editorRegistration: () => editorRegistration(shared),
    previewRegistration: () => previewRegistration(shared),
    nextPreview: () => nextPreview(shared),
    showPreview: async (generation, files) => showPreview(shared, generation, files),
    async reload() {
      const loaded = await loadWm(fs, shared.settings.wm);
      const picked = await loadPicker(fs, shared.settings.picker);

      shared.settings.wm = loaded.value;
      shared.settings.picker = picked.value;
      wm.configure(loaded.value.gap);
      size.removeEventListener("change", fit);
      size = query();
      size.addEventListener("change", fit);
      fit();

      return loaded.problem ?? picked.problem;
    },
    dispose() {
      document.removeEventListener("keydown", keys, { capture: true });
      size.removeEventListener("change", fit);
      stopWm();
      stopKernel();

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
