import { escapeCode, type listeners } from "../../core/src/index.ts";
import { keyAction } from "./keys.ts";
import { runs, type Cell, type Screen } from "./screen.ts";
import type { Tty } from "./terminal.ts";

export type TerminalDisplay = Pick<Tty, "input" | "interrupt" | "resize"> &
  Readonly<{
    screen: Pick<Screen, "take" | "lines" | "cursor">;
    onChange: ReturnType<typeof listeners<[string]>>["add"];
  }>;

export interface TerminalView {
  focus(): void;
  fit(): void;
  dispose(): void;
}

const announceMs = 700;

function spans(cells: ReadonlyArray<Cell>) {
  return runs(cells).map(({ text, style }) => {
    const span = document.createElement("span");

    span.textContent = text;
    span.className = style;

    return span;
  });
}

function renderLine(element: HTMLElement, cells: ReadonlyArray<Cell>, cursor?: number) {
  if (cursor === undefined) {
    element.replaceChildren(...spans(cells));

    return;
  }

  const mark = document.createElement("span");

  mark.className = "cursor";
  mark.textContent = cells[cursor]?.char ?? " ";

  element.replaceChildren(
    ...spans(cells.slice(0, cursor)),
    mark,
    ...spans(cells.slice(cursor + 1)),
  );
}

function visible(text: string) {
  let result = "";
  let isEscape = false;

  for (const char of text) {
    const isStart = char === escapeCode;
    const isFinal = char >= "@" && char <= "~" && char !== "[";

    if (!isEscape && !isStart && (char === "\n" || char >= " ")) {
      result += char;
    }

    isEscape = isStart || (isEscape && !isFinal);
  }

  return result;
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
  let cursorRow = -1;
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
    const { dropped, changed } = tty.screen.take();
    const lines = tty.screen.lines();
    const { row, column } = tty.screen.cursor();
    const isAtBottom = output.scrollHeight - output.scrollTop - output.clientHeight < 4;

    for (const element of elements.splice(0, dropped)) {
      element.remove();
    }

    cursorRow -= dropped;

    while (elements.length < lines.length) {
      const element = document.createElement("div");

      element.className = "tty-line";
      output.append(element);
      elements.push(element);
      changed.add(elements.length - 1);
    }

    changed.add(row);

    if (cursorRow >= 0) {
      changed.add(cursorRow);
    }

    for (const index of changed) {
      const element = elements[index];

      if (element) {
        renderLine(element, lines[index] ?? [], index === row ? column : undefined);
      }
    }

    cursorRow = row;

    if (isAtBottom) {
      output.scrollTop = output.scrollHeight;
    }
  }

  function schedule() {
    frame ||= requestAnimationFrame(draw);
  }

  function announce(text: string) {
    pending += visible(text);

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
    const action = keyAction(event, selection.length > 0);

    if (action.kind === "ignore") {
      return;
    }

    event.preventDefault();

    if (action.kind === "interrupt") {
      tty.interrupt();
    } else {
      tty.input(action.data);
    }
  }

  function paste(event: ClipboardEvent) {
    const text = event.clipboardData?.getData("text/plain") ?? "";

    event.preventDefault();
    tty.input(text.replaceAll("\r\n", "\r").replaceAll("\n", "\r"));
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
