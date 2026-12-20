import type { Editor, EditorStatus } from "./model.ts";

export type EditorDisplay = Omit<Editor, "open" | "setProblems">;

export interface EditorView {
  focus(): void;
  dispose(): void;
}

const labels = new Map<EditorStatus, string>([
  ["empty", "No file"],
  ["saved", "Saved"],
  ["pending", "Not saved"],
  ["memory", "Saved in memory only"],
  ["failed", "Save failed"],
  ["read-only", "Read only"],
]);

function lineOffset(text: string, line: number) {
  let offset = 0;

  for (let current = 1; current < line; current += 1) {
    const next = text.indexOf("\n", offset);

    if (next === -1) {
      return text.length;
    }

    offset = next + 1;
  }

  return offset;
}

function renderProblems(
  list: HTMLElement,
  editor: Pick<Editor, "problems">,
  area: HTMLTextAreaElement,
) {
  const items = editor.problems().map((problem) => {
    const item = document.createElement("li");
    const jump = document.createElement("button");

    jump.type = "button";
    jump.textContent = `Line ${String(problem.line)}: ${problem.message}`;

    jump.addEventListener("click", () => {
      const offset = lineOffset(area.value, problem.line) + Math.max(problem.column - 1, 0);

      area.focus();
      area.setSelectionRange(offset, offset);
    });

    item.append(jump);

    return item;
  });

  list.replaceChildren(...items);
  list.hidden = items.length === 0;
}

export function mountEditor(host: HTMLElement, editor: EditorDisplay): EditorView {
  const header = document.createElement("header");
  const name = document.createElement("code");
  const status = document.createElement("span");
  const save = document.createElement("button");
  const area = document.createElement("textarea");
  const problems = document.createElement("ul");

  header.className = "editor-bar";
  status.setAttribute("role", "status");
  status.className = "editor-status";
  save.type = "button";
  save.textContent = "Save";
  area.className = "editor-text";
  area.spellcheck = false;
  area.autocapitalize = "off";
  area.wrap = "off";
  problems.className = "editor-problems";
  problems.setAttribute("aria-label", "Problems");
  header.append(name, status, save);
  host.append(header, area, problems);

  function render() {
    const path = editor.path() ?? "";
    const state = editor.status();
    const error = editor.error();

    name.textContent = path;

    status.textContent = error
      ? `${labels.get(state) ?? state}: ${error}`
      : (labels.get(state) ?? state);

    status.dataset["state"] = state;
    area.readOnly = state === "read-only" || state === "empty";
    area.setAttribute("aria-label", `Contents of ${path}`);
    save.disabled = area.readOnly;

    if (area.value !== editor.text()) {
      area.value = editor.text();
    }

    renderProblems(problems, editor, area);
  }

  async function store() {
    await editor.save();
  }

  area.addEventListener("input", () => {
    editor.setText(area.value);
  });

  area.addEventListener("keydown", (event) => {
    if (!((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s")) {
      return;
    }

    event.preventDefault();
    void store();
  });

  save.addEventListener("click", () => {
    void store();
  });

  const stop = editor.subscribe(render);

  render();

  return {
    focus() {
      const offset = lineOffset(area.value, editor.line());

      area.focus();
      area.setSelectionRange(offset, offset);
    },
    dispose() {
      stop();
      host.replaceChildren();
    },
  };
}
