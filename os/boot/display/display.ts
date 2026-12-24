import type { Display, DisplayOptions, Shared } from "~/boot/display/types";
import { WindowLayer } from "~/boot/display/frames";
import { WindowSpace } from "~/boot/display/space";
import { TaskBar } from "~/boot/display/bar";
import { choose, download } from "~/boot/display/dialog";
import { exitWhenIdle, requestExit } from "~/boot/display/exit";
import { shortcuts } from "~/boot/display/keys";
import { navigateSite } from "~/boot/display/site";
import { attempt, forget, keepFocus } from "~/boot/display/shared";
import { openProgram, openTerminal, showTerminal } from "~/boot/display/windows";

export function createDisplay(options: DisplayOptions): Display {
  const { system, fs, page } = options;
  const layer = new WindowLayer();
  const space = new WindowSpace();

  space.spoken = "";
  page.bar.before(space, layer);
  document.documentElement.dataset["system"] = "running";

  const wm = options.windows;

  layer.className = "display-layer";
  layer.desk = wm.desk();

  layer.send = (message) => {
    wm.send(message);
  };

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

  layer.isAlive = isAlive;

  const shared: Shared = {
    options,
    wm,
    isAlive,
    windows: layer,
    opened: new Map(),
    announce(text) {
      space.spoken = text;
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
    space.isPage = isPage;
  }

  const query = () => matchMedia(`(min-width: ${String(wm.desk().minWidth)}px)`);
  let size = query();

  function fit() {
    space.minWidth = wm.desk().minWidth;
    space.isWide = size.matches;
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
    layer.desk = wm.desk();
    forget(shared);
    void keepFocus(shared);
    showSpace();
    refit();
    drawBar();
  });

  const stopKernel = system.subscribe(() => {
    layer.requestUpdate();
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
      document.removeEventListener("fullscreenchange", drawBar);
      bar.remove();
      page.main.hidden = false;

      layer.remove();
      space.remove();

      delete document.documentElement.dataset["system"];
    },
  };
}
