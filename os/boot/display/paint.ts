import type { Rect, Shown } from "~/boot/display/desk";
import type { Drag } from "~/boot/display/types";

const step = 16;

export function keyMove(event: KeyboardEvent, rect: Rect): Rect | undefined {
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
    ? { ...rect, w: rect.w + dx, h: rect.h + dy }
    : { ...rect, x: rect.x + dx, y: rect.y + dy };
}

export function dragged(drag: Drag, event: PointerEvent): Rect {
  const dx = event.clientX - drag.startX;
  const dy = event.clientY - drag.startY;

  return drag.mode === "move"
    ? { ...drag.rect, x: drag.rect.x + dx, y: drag.rect.y + dy }
    : { ...drag.rect, w: drag.rect.w + dx, h: drag.rect.h + dy };
}

export class Drags {
  readonly #pointer: { drag?: Drag } = {};
  readonly #send: (surface: number, rect: Rect) => void;

  readonly finish = () => {
    delete this.#pointer.drag;
  };

  constructor(send: (surface: number, rect: Rect) => void) {
    this.#send = send;
  }

  begin(window: Shown, mode: Drag["mode"], event: PointerEvent) {
    const target = event.currentTarget;

    if (!(target instanceof HTMLElement) || event.button !== 0) {
      return;
    }

    event.preventDefault();
    target.setPointerCapture(event.pointerId);

    this.#pointer.drag = {
      mode,
      id: window.surface,
      startX: event.clientX,
      startY: event.clientY,
      rect: window.rect,
    };
  }

  move(event: PointerEvent) {
    const { drag } = this.#pointer;

    if (drag) {
      this.#send(drag.id, dragged(drag, event));
    }
  }
}
