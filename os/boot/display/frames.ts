import type { manager } from "@packages/wm";
import type { Drag, Frame, Windows, WindowsView } from "~/boot/display/types";
import { button, dragged, keyMove, paint } from "~/boot/display/paint";

export function mountWindows(
  layer: HTMLElement,
  wm: Windows,
  isAlive: (pid: number) => boolean,
): WindowsView {
  const frames = new Map<number, Frame>();
  const pointer: { drag?: Drag } = {};

  function windowOf(pid: number) {
    return wm.desk().windows.find((item) => item.pid === pid);
  }

  function act(pid: number, message: (id: number) => manager.Message) {
    const window = windowOf(pid);

    if (window) {
      wm.send(message(window.id));
    }
  }

  function begin(pid: number, mode: Drag["mode"], event: PointerEvent) {
    const window = windowOf(pid);
    const target = event.currentTarget;

    if (!window || !(target instanceof HTMLElement) || event.button !== 0) {
      return;
    }

    event.preventDefault();
    target.setPointerCapture(event.pointerId);

    pointer.drag = {
      mode,
      id: window.id,
      startX: event.clientX,
      startY: event.clientY,
      rect: window.rect,
    };
  }

  function moving(event: PointerEvent) {
    if (pointer.drag) {
      wm.send({
        tag: "move",
        val: {
          id: pointer.drag.id,
          rect: dragged(pointer.drag, event),
        },
      });
    }
  }

  function finish() {
    delete pointer.drag;
  }

  function track(element: HTMLElement) {
    element.addEventListener("pointermove", moving);
    element.addEventListener("pointerup", finish);
    element.addEventListener("pointercancel", finish);
  }

  function toggle(pid: number) {
    act(pid, (id) => ({
      tag: "set-state",
      val: {
        id,
        state: windowOf(pid)?.state === "maximized" ? "normal" : "maximized",
      },
    }));
  }

  function create(window: manager.WindowInfo): Frame {
    const { pid } = window;
    const root = document.createElement("section");
    const bar = document.createElement("header");
    const heading = document.createElement("h2");
    const body = document.createElement("div");
    const corner = document.createElement("div");
    const controls = document.createElement("div");

    const maximize = button("Maximize", "□", () => {
      toggle(pid);
    });

    root.className = "window";
    bar.className = "window-bar";
    heading.tabIndex = 0;
    heading.title = "Drag to move. Arrow keys move, Shift and arrows resize.";
    body.className = "window-body";
    corner.className = "window-resize";
    corner.setAttribute("aria-hidden", "true");
    controls.className = "window-controls";

    controls.append(
      button(`Minimize ${window.title}`, "–", () => {
        act(pid, (id) => ({
          tag: "set-state",
          val: {
            id,
            state: "minimized",
          },
        }));
      }),
      maximize,
      button(`Close ${window.title}`, "×", () => {
        act(pid, (id) => ({
          tag: "close",
          val: id,
        }));
      }),
    );

    bar.append(heading, controls);
    root.append(bar, body, corner);

    root.addEventListener(
      "pointerdown",
      (event) => {
        const current = windowOf(pid);

        if (current && wm.desk().focused !== current.id) {
          wm.send({
            tag: "focus",
            val: current.id,
          });
        }

        if (event.altKey) {
          begin(pid, "move", event);
        }
      },
      { capture: true },
    );

    heading.addEventListener("pointerdown", (event) => {
      begin(pid, "move", event);
    });

    heading.addEventListener("dblclick", () => {
      toggle(pid);
    });

    heading.addEventListener("keydown", (event) => {
      const current = windowOf(pid);
      const change = current && keyMove(event, current.rect);

      if (!change) {
        return;
      }

      event.preventDefault();

      wm.send({
        tag: "move",
        val: {
          id: current.id,
          rect: change,
        },
      });
    });

    corner.addEventListener("pointerdown", (event) => {
      begin(pid, "resize", event);
    });

    for (const element of [root, heading, corner]) {
      track(element);
    }

    layer.append(root);

    return {
      root,
      heading,
      body,
      maximize,
    };
  }

  function render() {
    const windows = wm.desk().windows;
    const shown = new Set(windows.map((item) => item.pid));

    const away = frames
      .entries()
      .filter(([pid]) => !shown.has(pid))
      .toArray();

    for (const [, frame] of away) {
      frame.root.hidden = true;
    }

    const ended = away.filter(([pid]) => !isAlive(pid));

    for (const [pid, frame] of ended) {
      frame.root.remove();
      frames.delete(pid);
    }

    const state = {
      active: wm.desk().workspace,
      focused: wm.desk().focused,
    };

    for (const window of windows) {
      const frame = frames.get(window.pid) ?? create(window);

      frames.set(window.pid, frame);
      paint(frame, window, state);
    }
  }

  const stop = wm.subscribe(render);

  render();

  return {
    content: (pid) => frames.get(pid)?.body,
    refresh: render,
    dispose() {
      stop();

      for (const frame of frames.values()) {
        frame.root.remove();
      }

      frames.clear();
    },
  };
}
