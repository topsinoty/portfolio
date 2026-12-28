import * as z from "zod/mini";

const role = z.object({ service: z.string(), version: z.string(), pin: z.string() });
const terminal = z.object({
  windowKey: z.string(),
  cwd: z.string(),
  transcript: z.string(),
  input: z.string(),
});
const placed = z.object({
  key: z.string(),
  role,
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
  minimized: z.boolean(),
});

export const frame = z.object({
  focused: z.nullish(z.string()),
  terminals: z.array(terminal),
  windows: z.array(placed),
});

export type Frame = z.infer<typeof frame>;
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

function terminalBody(body: HTMLElement, key: string, send: Send) {
  const transcript = document.createElement("pre");
  const prompt = document.createElement("label");
  const input = document.createElement("input");

  transcript.className = "tty";
  input.className = "tty-line";
  input.autocomplete = "off";
  input.spellcheck = false;
  input.addEventListener("input", () => {
    send("Draft", { key, input: input.value });
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      send("Submit", { key });
    }
  });
  prompt.append(input);
  body.replaceChildren(transcript, prompt);

  return { transcript, prompt, input };
}

export function paintWindow(
  section: HTMLElement,
  shown: { placed: Frame["windows"][number]; terminal?: Frame["terminals"][number] },
  send: Send,
) {
  const { placed: window, terminal: tty } = shown;
  const [bar, body] = section.children;
  const title = bar?.firstElementChild;

  section.hidden = window.minimized;
  section.style.left = `${String(window.x)}px`;
  section.style.top = `${String(window.y)}px`;
  section.style.width = `${String(window.width)}px`;
  section.style.height = `${String(window.height)}px`;
  section.setAttribute("aria-label", tty ? "Terminal" : window.role.service);

  if (title instanceof HTMLElement) {
    title.textContent = section.getAttribute("aria-label");
  }

  if (!tty || !(body instanceof HTMLElement)) {
    return;
  }
  const parts = body.querySelector("input") ? undefined : terminalBody(body, window.key, send);
  const transcript = parts?.transcript ?? body.querySelector("pre");
  const input = parts?.input ?? body.querySelector("input");

  if (transcript) {
    transcript.textContent = tty.transcript;
  }

  input?.setAttribute("aria-label", `Command line in ${tty.cwd}`);

  if (input && document.activeElement !== input) {
    input.value = tty.input;
  }
}
