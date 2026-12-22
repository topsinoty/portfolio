import type { Status } from "@packages/web-editor";
import type { EditorHandle } from "~/boot/display/editing";

type EditorView = Readonly<{
  focus(): void;
  dispose(): void;
}>;

const labels = new Map<Status, string>([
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

export function mountEditor(host: HTMLElement, editor: EditorHandle): EditorView {
  const header = document.createElement("header");
  const name = document.createElement("code");
  const status = document.createElement("span");
  const save = document.createElement("button");
  const area = document.createElement("textarea");

  header.className = "editor-bar";
  status.setAttribute("role", "status");
  status.className = "editor-status";
  save.type = "button";
  save.textContent = "Save";
  area.className = "editor-text";
  area.spellcheck = false;
  area.autocapitalize = "off";
  area.wrap = "off";
  header.append(name, status, save);
  host.append(header, area);

  function render() {
    const { path = "", status: state, error, value } = editor.state();

    name.textContent = path;

    status.textContent = error
      ? `${labels.get(state) ?? state}: ${error}`
      : (labels.get(state) ?? state);

    status.dataset["state"] = state;
    area.readOnly = state === "read-only" || state === "empty";
    area.setAttribute("aria-label", `Contents of ${path}`);
    save.disabled = area.readOnly;

    if (area.value !== value) {
      area.value = value;
    }
  }

  async function store() {
    await editor.save();
  }

  area.addEventListener("input", () => {
    editor.edit(area.value);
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
      const offset = lineOffset(area.value, editor.state().line);

      area.focus();
      area.setSelectionRange(offset, offset);
    },
    dispose() {
      stop();
      host.replaceChildren();
    },
  };
}
