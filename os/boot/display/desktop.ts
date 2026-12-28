import * as z from "zod/mini";
import { type Frame, type Send, frame, paintWindow, windowFor } from "~/boot/display/window";

const role = z.object({ service: z.string(), version: z.string(), pin: z.string() });
const settings = z.object({ terminal: role });
const message = z.union([
  z.object({ operation: z.string(), frame }),
  z.object({ refused: z.string() }),
  z.object({ failed: z.string() }),
]);

function here(path: string) {
  return new URL(path, import.meta.url);
}

function stylesheet() {
  const link = document.createElement("link");

  link.rel = "stylesheet";
  link.href = here("../wm/display.css").href;
  document.head.append(link);

  return link;
}

function task(label: string, pressed: boolean | undefined, act: () => void) {
  const button = document.createElement("button");

  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", act);

  if (pressed !== undefined) {
    button.setAttribute("aria-pressed", String(pressed));
  }

  return button;
}

function paint(layer: HTMLElement, shown: Frame, send: Send) {
  const kept = new Map(
    [...layer.querySelectorAll<HTMLElement>(".window")].map((item) => [item.dataset["key"], item]),
  );

  for (const [index, placed] of shown.windows.entries()) {
    const section = kept.get(placed.key) ?? windowFor(placed.key, send);
    const terminal = shown.terminals.find((item) => item.windowKey === placed.key);

    kept.delete(placed.key);
    section.dataset["key"] = placed.key;
    section.style.zIndex = String(index + 1);
    section.classList.toggle("focused", shown.focused === placed.key);
    paintWindow(section, terminal ? { placed, terminal } : { placed }, send);

    if (!section.isConnected) {
      layer.append(section);
    }
  }

  for (const section of kept.values()) {
    section.remove();
  }
}

function tasks(shown: Frame, send: Send) {
  return shown.windows.map((placed) =>
    task(
      shown.terminals.some((item) => item.windowKey === placed.key)
        ? "Terminal"
        : placed.role.service,
      !placed.minimized,
      () => {
        if (placed.minimized) {
          send("Minimize", { key: placed.key, minimized: false });
        } else {
          send("Focus", { key: placed.key });
        }
      },
    ),
  );
}

export async function enter(left: () => void) {
  const response = await fetch(here("desktop.json"));
  const { terminal } = settings.parse(await response.json());
  const worker = new Worker(here("kernel.js"), { type: "module" });
  const layer = document.createElement("div");
  const bar = document.querySelector("#tasks");
  const link = stylesheet();
  const first = Promise.withResolvers<undefined>();
  const last: { frame?: Frame } = {};
  const send: Send = (operation, input) => {
    worker.postMessage({ operation, input });
  };
  const close = () => {
    worker.terminate();
    layer.remove();
    link.remove();
    bar?.replaceChildren();
    delete document.documentElement.dataset["system"];
  };
  const controls = [
    task("New terminal", undefined, () => {
      send("Open", { role: terminal, terminal: true });
    }),
    task("Exit", undefined, () => {
      close();
      left();
    }),
  ];
  const show = (shown: Frame) => {
    last.frame = shown;
    paint(layer, shown, send);
    bar?.replaceChildren(...controls, ...tasks(shown, send));
    first.resolve(undefined);
  };

  layer.className = "display-layer";
  worker.addEventListener("message", (event: MessageEvent<unknown>) => {
    const received = message.parse(event.data);

    if ("frame" in received) {
      show(received.frame);
    } else if ("failed" in received) {
      first.reject(new Error(received.failed));
    } else if (last.frame) {
      show(last.frame);
    }
  });
  worker.addEventListener("error", () => {
    first.reject(new Error("The kernel Worker failed"));
  });
  document.body.append(layer);

  try {
    await first.promise;
  } catch (error) {
    close();
    throw error;
  }

  document.documentElement.dataset["system"] = "running";
}
