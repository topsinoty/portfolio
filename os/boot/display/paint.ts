import type { manager } from "@packages/wm";
import type { Drag, Frame } from "~/boot/display/types";

const step = 16;
const ariaLabel = "aria-label";

export function button(label: string, text: string, action: () => void) {
  const element = document.createElement("button");

  element.type = "button";
  element.textContent = text;
  element.setAttribute(ariaLabel, label);
  element.addEventListener("click", action);

  return element;
}

export function keyMove(
  event: KeyboardEvent,
  rect: manager.Rect,
): Partial<manager.Rect> | undefined {
  const moves = new Map([
    ["ArrowLeft", [-step, 0]],
    ["ArrowRight", [step, 0]],
    ["ArrowUp", [0, -step]],
    ["ArrowDown", [0, step]],
  ]);

  const [dx = 0, dy = 0] = moves.get(event.key) ?? [];

  if (dx === 0 && dy === 0) {
    return undefined;
  }

  return event.shiftKey
    ? {
        w: rect.w + dx,
        h: rect.h + dy,
      }
    : {
        x: rect.x + dx,
        y: rect.y + dy,
      };
}

export function dragged(drag: Drag, event: PointerEvent): Partial<manager.Rect> {
  const dx = event.clientX - drag.startX;
  const dy = event.clientY - drag.startY;

  return drag.mode === "move"
    ? {
        x: drag.rect.x + dx,
        y: drag.rect.y + dy,
      }
    : {
        w: drag.rect.w + dx,
        h: drag.rect.h + dy,
      };
}

export function paint(
  frame: Frame,
  window: manager.WindowInfo,
  state: { active: number; focused: number | undefined },
) {
  const { root, heading, maximize } = frame;
  const { rect } = window;
  const isMaximized = window.state === "maximized";

  root.hidden = window.workspace !== state.active || window.state === "minimized";
  root.classList.toggle("focused", window.id === state.focused);
  root.classList.toggle("maximized", isMaximized);
  root.style.zIndex = String(window.z + 10);
  root.style.inset = isMaximized ? "0" : "";
  root.style.left = isMaximized ? "" : `${String(rect.x)}px`;
  root.style.top = isMaximized ? "" : `${String(rect.y)}px`;
  root.style.width = isMaximized ? "" : `${String(rect.w)}px`;
  root.style.height = isMaximized ? "" : `${String(rect.h)}px`;
  root.setAttribute(ariaLabel, window.title);
  heading.textContent = window.title;

  maximize.setAttribute(
    "aria-label",
    isMaximized ? `Restore ${window.title}` : `Maximize ${window.title}`,
  );

  maximize.textContent = isMaximized ? "❐" : "□";
}
