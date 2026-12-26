import type { Display, DisplayOptions, Shared } from "~/boot/display/types";
import { WindowLayer } from "~/boot/display/frames";
import { WindowSpace } from "~/boot/display/space";
import { TaskBar } from "~/boot/display/bar";
import { choose, download } from "~/boot/display/dialog";
import { exitWhenIdle, requestExit } from "~/boot/display/exit";
import { focusDesk, shortcuts } from "~/boot/display/keys";
import { navigateSite } from "~/boot/display/site";
import { attempt, keepFocus } from "~/boot/display/shared";

export function createDisplay(options: DisplayOptions): Display {
  const { system, fs, page } = options;
  const layer = new WindowLayer();
  const space = new WindowSpace();

  space.spoken = "";
  page.bar.before(space, layer);
  document.documentElement.dataset["system"] = "running";

  const { surfaces } = options;

  layer.className = "display-layer";
  layer.surfaces = surfaces;

  const area = new ResizeObserver(() => {
    surfaces.resize({ width: layer.clientWidth, height: layer.clientHeight });
  });

  area.observe(layer);

  const shared: Shared = {
    options,
    surfaces,
    windows: layer,
    announce(text) {
      space.spoken = text;
    },
  };

  const bar = new TaskBar();

  bar.release = options.release;

  bar.actions = {
    request: (request) => {
      surfaces.request(request);
    },
    exit: attempt(shared, requestExit),
    fullscreen: () => void document.documentElement.requestFullscreen().catch(() => undefined),
  };

  function drawBar() {
    bar.desk = surfaces.desk;
    bar.windows = surfaces.shown();
    bar.snapshot = system.snapshot();
    bar.status = fs.status();
    bar.canFullscreen = document.fullscreenElement === null && document.fullscreenEnabled;
  }

  drawBar();
  page.tasks.append(bar);
  document.addEventListener("fullscreenchange", drawBar);

  function showSpace() {
    const { workspace, page: pinned } = surfaces.desk;
    const isPage = workspace === pinned;

    page.main.hidden = !isPage;
    space.isPage = isPage;
  }

  const query = () => matchMedia(`(min-width: ${String(surfaces.desk.minWidth)}px)`);
  let size = query();

  function fit() {
    space.minWidth = surfaces.desk.minWidth;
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

  const last = { ids: new Set<number>(), focused: surfaces.desk.focused };

  const stopDesk = surfaces.changed.add(() => {
    const ids = new Set(surfaces.shown().map((item) => item.surface));
    const { focused } = surfaces.desk;

    if (ids.difference(last.ids).size > 0) {
      shared.announce("Window opened");
    }

    if (last.ids.difference(ids).size > 0) {
      shared.announce("Window closed");
    }

    layer.requestUpdate();
    showSpace();
    refit();
    drawBar();

    if (focused !== last.focused || ids.size < last.ids.size) {
      focusDesk(shared);
    } else {
      void keepFocus(shared);
    }

    last.ids = ids;
    last.focused = focused;
  });

  const stopKernel = system.subscribe(() => {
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
    announce: shared.announce,
    dispose() {
      document.removeEventListener("keydown", keys, { capture: true });
      size.removeEventListener("change", fit);
      stopIdle();
      stopDesk();
      stopKernel();
      stopSite();
      area.disconnect();

      document.removeEventListener("fullscreenchange", drawBar);
      bar.remove();
      page.main.hidden = false;

      layer.remove();
      space.remove();

      delete document.documentElement.dataset["system"];
    },
  };
}
