import type { app } from "@modules/app@1";
import { listeners } from "~/lib/runtime/core";
import {
  unmanaged,
  type Desk,
  type Frame,
  type Grabs,
  type Line,
  type Shown,
} from "~/boot/display/desk";

interface Surface {
  readonly id: number;
  readonly owner: number;
  readonly lines: Array<Line>;
  title: string;
}

export type Deliver = (pid: number, input: app.Input) => void;

export class Surfaces {
  readonly #items = new Map<number, Surface>();
  readonly #deliver: Deliver;
  #next = 1;
  #manager: number | undefined;
  #area: app.Area = { width: 0, height: 0 };
  readonly changed = listeners<[]>();
  readonly drawn = listeners<[number]>();
  desk: Desk = unmanaged;
  grabs: Grabs = { modifier: "Alt", keys: [] };

  constructor(deliver: Deliver) {
    this.#deliver = deliver;
  }

  #own(owner: number, id: number) {
    const item = this.#items.get(id);

    if (item?.owner !== owner) {
      throw new Error("NOT_FOUND");
    }

    return item;
  }

  #tell(input: app.Input) {
    if (this.#manager !== undefined) {
      this.#deliver(this.#manager, input);
    }
  }

  #managed(pid: number) {
    if (pid !== this.#manager) {
      throw new Error("DENIED");
    }
  }

  #remove(id: number) {
    this.#items.delete(id);
    this.#tell({ tag: "closed", val: id });
    this.#place();
  }

  #place() {
    if (this.#manager === undefined) {
      const { workspace } = this.desk;
      const state: Shown["state"] = "maximized";
      const windows = this.#items
        .keys()
        .map((id) => ({ surface: id, rect: { x: 0, y: 0, w: 0, h: 0 }, state, workspace, z: id }))
        .toArray();

      this.desk = { ...this.desk, windows, focused: windows.at(-1)?.surface };
    }

    this.changed.emit();
  }

  shown(): ReadonlyArray<Shown> {
    return this.desk.windows
      .filter((window) => this.#items.has(window.surface))
      .map((window) => ({ ...window, title: this.#items.get(window.surface)?.title ?? "" }));
  }

  open(owner: number, title: string) {
    const id = this.#next++;

    this.#items.set(id, { id, owner, title, lines: [] });
    this.#tell({ tag: "opened", val: { id, pid: owner, title } });
    this.#place();

    return id;
  }

  draw(owner: number, id: number, frame: Frame) {
    const { lines } = this.#own(owner, id);

    lines.splice(0, frame.dropped);

    while (lines.length < frame.total) {
      lines.push({ before: [], after: [] });
    }

    for (const { index, ...line } of frame.lines) {
      lines[index] = line;
    }

    lines.length = frame.total;
    this.drawn.emit(id);
  }

  lines(id: number): ReadonlyArray<Line> {
    return this.#items.get(id)?.lines ?? [];
  }

  title(owner: number, id: number, title: string) {
    const item = this.#own(owner, id);

    item.title = title;
    this.#tell({ tag: "titled", val: { id, pid: owner, title } });
    this.changed.emit();
  }

  close(owner: number, id: number) {
    this.#own(owner, id);
    this.#remove(id);
  }

  exited(pid: number) {
    const owned = this.#items.values().filter(({ owner }) => owner === pid);

    for (const item of owned) {
      this.#remove(item.id);
    }

    if (pid !== this.#manager) {
      return;
    }

    this.#manager = undefined;
    this.grabs = { ...this.grabs, keys: [] };
    this.desk = { ...unmanaged, workspace: this.desk.workspace };
    this.#place();
  }

  subscribe(pid: number) {
    this.#manager = pid;
    this.#tell({ tag: "area", val: this.#area });

    for (const { id, owner, title } of this.#items.values()) {
      this.#tell({ tag: "opened", val: { id, pid: owner, title } });
    }
  }

  arrange(pid: number, desk: Desk) {
    this.#managed(pid);
    this.desk = desk;
    this.changed.emit();
  }

  grab(pid: number, grabs: Grabs) {
    this.#managed(pid);
    this.grabs = grabs;
  }

  dismiss(pid: number, id: number) {
    this.#managed(pid);
    this.input(id, { tag: "close", val: id });
  }

  input(id: number, input: app.Input) {
    const item = this.#items.get(id);

    if (item) {
      this.#deliver(item.owner, input);
    }
  }

  resize(area: app.Area) {
    this.#area = area;
    this.#tell({ tag: "area", val: area });
  }

  key(key: string) {
    this.#tell({ tag: "grabbed", val: key });
  }

  request(request: app.Request) {
    if (this.#manager !== undefined) {
      this.#tell({ tag: "requested", val: request });
    } else if (request.tag === "close") {
      this.input(request.val, { tag: "close", val: request.val });
    } else if (request.tag === "workspace") {
      this.desk = { ...this.desk, workspace: request.val };
      this.#place();
    }
  }
}
