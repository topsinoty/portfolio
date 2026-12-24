import type { Display, DisplayOptions, Shared } from "~/boot/display/types";
import { mountWindows } from "~/boot/display/frames";
import { TaskBar } from "~/boot/display/bar";
import { choose, download } from "~/boot/display/dialog";
import { exitWhenIdle, requestExit } from "~/boot/display/exit";
import { shortcuts } from "~/boot/display/keys";
import { navigateSite } from "~/boot/display/site";
import { attempt, forget, keepFocus } from "~/boot/display/shared";
import { openProgram, openTerminal, showTerminal } from "~/boot/display/windows";

function division(className: string) {
  const created = document.createElement("div");

  created.className = className;

  return created;
}

function windowSpace() {
  const section = document.createElement("main");
  const heading = document.createElement("h1");
  const text = document.createElement("p");

  section.id = "workspace-2";
  section.tabIndex = -1;
  section.setAttribute("aria-labelledby", "workspace-2-title");
  heading.id = "workspace-2-title";
  heading.textContent = "Windows";

  text.textContent =
    "Press Alt+Enter for a terminal. Type open and a command to run it in a window.";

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
  const space = windowSpace();
  const live = division("visually-hidden");
  const narrow = division("narrow-window");

  live.setAttribute("aria-live", "polite");
  narrow.setAttribute("role", "status");
  page.bar.before(space, layer, narrow, live);
  document.documentElement.dataset["system"] = "running";

  const wm = options.windows;

  const area = new ResizeObserver(() => {
    wm.send({
      tag: "resize",
      val: {
        width: layer.clientWidth,
        height: layer.clientHeight,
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
    terminals: new Map(),
  };

  const bar = new TaskBar();

  bar.release = options.release;

  bar.actions = {
    send: (message) => {
      wm.send(message);
    },
    terminal: attempt(shared, openTerminal),
    exit: attempt(shared, requestExit),
    fullscreen: () => void document.documentElement.requestFullscreen().catch(() => undefined),
  };

  function drawBar() {
    bar.desk = wm.desk();
    bar.snapshot = system.snapshot();
    bar.status = fs.status();
    bar.canFullscreen = document.fullscreenElement === null && document.fullscreenEnabled;
  }

  drawBar();
  page.tasks.append(bar);
  document.addEventListener("fullscreenchange", drawBar);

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
    drawBar();
  });

  const stopKernel = system.subscribe(() => {
    shared.windows.refresh();
    forget(shared);
    drawBar();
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
    open: async (command, parameters) => openProgram(shared, command, parameters),
    announce: shared.announce,
    showTerminal: async (pid, port, transcript) => showTerminal(shared, pid, port, transcript),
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
      document.removeEventListener("fullscreenchange", drawBar);
      bar.remove();
      page.main.hidden = false;

      for (const part of [layer, space, narrow, live]) {
        part.remove();
      }

      delete document.documentElement.dataset["system"];
    },
  };
}
