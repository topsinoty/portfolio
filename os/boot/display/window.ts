import * as z from "zod/mini";

const placed = z.object({
  key: z.string(),
  application: z.string(),
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
  minimized: z.boolean(),
});
const field = z.object({ label: z.string(), text: z.string() });
const surface = z.object({ title: z.string(), text: z.string(), field: z.nullish(field) });
const view = z.object({ window: placed, surface: z.nullish(surface) });

export const frame = z.object({ focused: z.nullish(z.string()), views: z.array(view) });

export type Frame = z.infer<typeof frame>;
type Surface = z.infer<typeof surface>;
type View = Frame["views"][number];
export type Send = (operation: string, input: Record<string, unknown>) => void;

function control(label: string, text: string, act: () => void) {
  const button = document.createElement("button");

  button.type = "button";
  button.textContent = text;
  button.setAttribute("aria-label", label);
  button.addEventListener("click", act);

  return button;
}

function place(section: HTMLElement, key: string, send: Send) {
  const { offsetLeft: x, offsetTop: y, offsetWidth: width, offsetHeight: height } = section;

  send("Place", { key, x, y, width, height });
}

function drag(section: HTMLElement, handle: HTMLElement, key: string, isMove: boolean, send: Send) {
  handle.addEventListener("pointerdown", (event) => {
    if (event.target instanceof HTMLButtonElement) {
      return;
    }
    const start = { x: event.clientX, y: event.clientY };
    const from = isMove
      ? { first: section.offsetLeft, second: section.offsetTop }
      : { first: section.offsetWidth, second: section.offsetHeight };
    const move = (moved: PointerEvent) => {
      const first = `${String(from.first + moved.clientX - start.x)}px`;
      const second = `${String(from.second + moved.clientY - start.y)}px`;

      if (isMove) {
        section.style.left = first;
        section.style.top = second;
      } else {
        section.style.width = first;
        section.style.height = second;
      }
    };

    handle.setPointerCapture(event.pointerId);
    handle.addEventListener("pointermove", move);
    handle.addEventListener(
      "pointerup",
      () => {
        handle.removeEventListener("pointermove", move);
        place(section, key, send);
      },
      { once: true },
    );
  });
}

export function windowFor(key: string, send: Send) {
  const section = document.createElement("section");
  const bar = document.createElement("header");
  const title = document.createElement("h2");
  const controls = document.createElement("div");
  const body = document.createElement("div");
  const resize = document.createElement("div");

  section.className = "window";
  bar.className = "window-bar";
  controls.className = "window-controls";
  body.className = "window-body";
  resize.className = "window-resize";
  controls.append(
    control("Minimize", "–", () => {
      send("Minimize", { key, minimized: true });
    }),
    control("Close", "×", () => {
      send("Close", { key });
    }),
  );
  bar.append(title, controls);
  section.append(bar, body, resize);
  section.addEventListener("pointerdown", () => {
    if (!section.classList.contains("focused")) {
      send("Focus", { key });
    }
  });
  drag(section, bar, key, true, send);
  drag(section, resize, key, false, send);

  return section;
}

export function titleOf({ window, surface: shown }: View) {
  return shown?.title ?? window.application;
}

function fieldFor(body: HTMLElement, key: string, send: Send) {
  const label = document.createElement("label");
  const input = document.createElement("input");
  const type = (isEntered: boolean) => {
    send("Input", { key, text: input.value, entered: isEntered });
  };

  input.className = "surface-field";
  input.autocomplete = "off";
  input.spellcheck = false;
  input.addEventListener("input", () => {
    type(false);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      type(true);
    }
  });
  label.append(input);
  body.append(label);

  return input;
}

function textFor(body: HTMLElement) {
  const text = document.createElement("pre");

  text.className = "surface-text";
  body.prepend(text);

  return text;
}

function paintSurface(body: HTMLElement, key: string, shown: Surface, send: Send) {
  const text = body.querySelector("pre") ?? textFor(body);

  text.textContent = shown.text;

  if (!shown.field) {
    body.querySelector("label")?.remove();

    return;
  }

  const input = body.querySelector("input") ?? fieldFor(body, key, send);

  input.setAttribute("aria-label", shown.field.label);

  if (document.activeElement !== input) {
    input.value = shown.field.text;
  }
}

export function paintWindow(section: HTMLElement, painted: View, send: Send) {
  const { window, surface: shown } = painted;
  const [bar, body] = section.children;
  const title = bar?.firstElementChild;

  section.hidden = window.minimized;
  section.style.left = `${String(window.x)}px`;
  section.style.top = `${String(window.y)}px`;
  section.style.width = `${String(window.width)}px`;
  section.style.height = `${String(window.height)}px`;
  section.setAttribute("aria-label", titleOf(painted));

  if (title instanceof HTMLElement) {
    title.textContent = titleOf(painted);
  }

  if (shown && body instanceof HTMLElement) {
    paintSurface(body, window.key, shown, send);
  }
}
