import type { tty } from "@packages/tty";
import type { TerminalDisplay } from "~/boot/display/terminal";

type TerminalView = Readonly<{
  focus(): void;
  fit(): void;
  dispose(): void;
}>;

const announceMs = 700;

function spans(runs: ReadonlyArray<tty.Run>) {
  return runs.map(({ text, style }) => {
    const span = document.createElement("span");

    span.textContent = text;
    span.className = style;

    return span;
  });
}

export function mountTerminal(
  host: HTMLElement,
  tty: TerminalDisplay,
  label: string,
): TerminalView {
  const output = document.createElement("div");
  const live = document.createElement("div");
  const measure = document.createElement("span");
  const elements: Array<HTMLElement> = [];
  let frame = 0;
  let pending = "";
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isWaiting = false;

  output.className = "tty";
  output.tabIndex = 0;
  output.setAttribute("role", "textbox");
  output.setAttribute("aria-label", label);
  output.setAttribute("aria-multiline", "true");
  output.setAttribute("aria-readonly", "false");
  live.className = "visually-hidden";
  live.setAttribute("aria-live", "polite");
  measure.className = "tty-measure";
  measure.textContent = "M";
  measure.setAttribute("aria-hidden", "true");
  host.append(output, live, measure);

  function draw() {
    frame = 0;
    const update = tty.draw();

    if (!update) {
      return;
    }

    const isAtBottom = output.scrollHeight - output.scrollTop - output.clientHeight < 4;

    for (const element of elements.splice(0, update.dropped)) {
      element.remove();
    }

    while (elements.length < update.total) {
      const element = document.createElement("div");

      element.className = "tty-line";
      output.append(element);
      elements.push(element);
    }

    for (const line of update.lines) {
      const mark = document.createElement("span");

      mark.className = "cursor";
      mark.textContent = line.cursor ?? "";

      elements[line.index]?.replaceChildren(
        ...spans(line.before),
        ...(line.cursor === undefined ? [] : [mark]),
        ...spans(line.after),
      );
    }

    if (isAtBottom) {
      output.scrollTop = output.scrollHeight;
    }
  }

  function schedule() {
    frame ||= requestAnimationFrame(draw);
  }

  function announce(text: string) {
    pending += text;

    if (isWaiting) {
      return;
    }

    isWaiting = true;

    timer = setTimeout(() => {
      isWaiting = false;
      const lines = pending.trim().split("\n").slice(-3);

      pending = "";
      live.textContent = lines.join(" ");
    }, announceMs);
  }

  const stop = tty.onChange((text) => {
    schedule();
    announce(text);
  });

  function keydown(event: KeyboardEvent) {
    const selection = getSelection()?.toString() ?? "";

    if (tty.key(event, selection.length > 0)) {
      event.preventDefault();
    }
  }

  function paste(event: ClipboardEvent) {
    const text = event.clipboardData?.getData("text/plain") ?? "";

    event.preventDefault();
    tty.paste(text);
  }

  output.addEventListener("keydown", keydown);
  output.addEventListener("paste", paste);

  function fit() {
    const { width, height } = measure.getBoundingClientRect();

    if (width > 0 && height > 0) {
      tty.resize(
        Math.max(Math.floor(output.clientWidth / width), 20),
        Math.max(Math.floor(output.clientHeight / height), 4),
      );
    }
  }

  const observer = new ResizeObserver(fit);

  observer.observe(output);
  schedule();

  return {
    fit,
    focus: () => {
      output.focus();
    },
    dispose() {
      stop();
      observer.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      output.removeEventListener("keydown", keydown);
      output.removeEventListener("paste", paste);
      host.replaceChildren();
    },
  };
}
