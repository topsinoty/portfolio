import type { Entry, Match } from "@packages/picker";

type Filter = (query: string, limit: number) => ReadonlyArray<Match>;

export type PickRequest = Readonly<{
  title: string;
  picker: {
    filter(...parameters: Parameters<Filter>): ReturnType<Filter> | Promise<ReturnType<Filter>>;
  };
  multiple?: boolean;
  lines?: number;
  position?: "top" | "centre";
  signal?: AbortSignal;
}>;

export interface View {
  readonly dialog: HTMLDialogElement;
  readonly input: HTMLInputElement;
  readonly list: HTMLUListElement;
  readonly request: PickRequest;
  readonly chosen: Set<string>;
  matches: ReadonlyArray<Match>;
  active: number;
}

function highlighted(entry: Entry, positions: ReadonlyArray<number>) {
  const marks = new Set(positions);
  const fragment = document.createDocumentFragment();

  for (let index = 0; index < entry.label.length; index += 1) {
    const char = entry.label.charAt(index);

    if (marks.has(index)) {
      const mark = document.createElement("mark");

      mark.textContent = char;
      fragment.append(mark);
    } else {
      fragment.append(char);
    }
  }

  return fragment;
}

function option(view: View, match: Match, index: number) {
  const item = document.createElement("li");
  const kind = document.createElement("span");
  const { entry } = match;

  item.id = `${view.list.id}-${String(index)}`;
  item.setAttribute("role", "option");
  item.setAttribute("aria-selected", String(index === view.active));
  item.dataset["chosen"] = String(view.chosen.has(entry.value));
  kind.className = "pick-kind";
  kind.textContent = entry.kind;
  item.append(highlighted(entry, match.positions), kind);

  return item;
}

function render(view: View) {
  const { list, input } = view;

  view.active = Math.min(view.active, Math.max(view.matches.length - 1, 0));
  list.replaceChildren(...view.matches.map((match, index) => option(view, match, index)));

  const active = view.matches.length > 0 ? `${list.id}-${String(view.active)}` : "";

  input.setAttribute("aria-activedescendant", active);
  list.children.item(view.active)?.scrollIntoView({ block: "nearest" });
}

async function filter(view: View) {
  const { input, request } = view;
  const query = input.value;

  view.matches = [];

  try {
    const matches = await request.picker.filter(query, request.lines ?? 12);

    if (query === input.value && view.dialog.open) {
      view.matches = matches;
      render(view);
    }
  } catch {
    view.dialog.close();
  }
}

function current(view: View) {
  return view.matches[view.active]?.entry;
}

function chooseAll(view: View): ReadonlyArray<string> {
  const entry = current(view);

  if (entry) {
    view.chosen.add(entry.value);
  }

  return [...view.chosen];
}

function moveBy(view: View, delta: number) {
  const size = view.matches.length;

  view.active = size === 0 ? 0 : (view.active + delta + size) % size;
  render(view);
}

function keys(view: View, finish: (values: ReadonlyArray<string>) => void) {
  return (event: KeyboardEvent) => {
    const entry = current(view);

    const actions = new Map<string, () => void>([
      [
        "ArrowDown",
        () => {
          moveBy(view, 1);
        },
      ],
      [
        "ArrowUp",
        () => {
          moveBy(view, -1);
        },
      ],
      [
        "Tab",
        () => {
          view.input.value = entry?.label ?? view.input.value;
          void filter(view);
        },
      ],
      [
        "Enter",
        () => {
          const isAdding = event.shiftKey && view.request.multiple === true;

          if (entry && isAdding) {
            view.chosen.add(entry.value);
            render(view);

            return;
          }

          if (entry || view.chosen.size > 0) {
            finish(chooseAll(view));
          }
        },
      ],
    ]);

    const action = actions.get(event.key);

    if (!action) {
      return;
    }

    event.preventDefault();
    action();
  };
}

export async function pick(
  host: HTMLElement,
  request: PickRequest,
): Promise<ReadonlyArray<string>> {
  const dialog = document.createElement("dialog");
  const label = document.createElement("label");
  const input = document.createElement("input");
  const list = document.createElement("ul");
  const opener = document.activeElement;

  dialog.className = `picker picker-${request.position ?? "top"}`;
  list.id = `picker-${crypto.randomUUID()}`;
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", request.title);
  label.textContent = request.title;
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-expanded", "true");
  input.setAttribute("aria-controls", list.id);
  input.setAttribute("aria-autocomplete", "list");
  input.autocomplete = "off";
  input.spellcheck = false;
  label.append(input);
  dialog.append(label, list);
  host.append(dialog);

  const view: View = {
    dialog,
    input,
    list,
    request,
    chosen: new Set(),
    matches: [],
    active: 0,
  };

  const { promise, resolve } = Promise.withResolvers<ReadonlyArray<string>>();

  function finish(values: ReadonlyArray<string>) {
    resolve(values);
    dialog.close();
  }

  input.addEventListener("input", () => {
    view.active = 0;
    void filter(view);
  });

  input.addEventListener("keydown", keys(view, finish));

  list.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target.closest("li") : undefined;
    const index = target ? [...list.children].indexOf(target) : -1;

    if (index === -1) {
      return;
    }

    view.active = index;
    finish(chooseAll(view));
  });

  function close() {
    dialog.close();
  }

  request.signal?.addEventListener("abort", close, { once: true });

  dialog.addEventListener("close", () => {
    request.signal?.removeEventListener("abort", close);
    resolve([]);
    dialog.remove();

    if (opener instanceof HTMLElement) {
      opener.focus();
    }
  });

  dialog.showModal();
  void filter(view);
  input.focus();

  return promise;
}
