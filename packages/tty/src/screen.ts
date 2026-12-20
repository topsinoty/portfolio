import { csi, rubout, escapeCode, isDigits } from "../../foundation/src/index.ts";

const scrollback = 5000;
const trim = 100;

export interface Run {
  readonly text: string;
  readonly style: string;
}
export interface Cell {
  readonly char: string;
  readonly style: string;
}
export interface Changes {
  readonly dropped: number;
  readonly changed: Set<number>;
}
export interface Screen {
  write(text: string): void;
  resize(columns: number, rows: number): void;
  lines(): ReadonlyArray<ReadonlyArray<Cell>>;
  cursor(): { readonly row: number; readonly column: number };
  take(): Changes;
  size(): { readonly columns: number; readonly rows: number };
}

interface Grid {
  readonly lines: Array<Array<Cell>>;
  columns: number;
  rows: number;
  row: number;
  column: number;
  readonly style: Set<string>;
  styleKey: string;
  dropped: number;
  changed: Set<number>;
  pending: string;
}

const attributes = new Map([
  [1, "bold"],
  [2, "dim"],
  [3, "italic"],
  [4, "underline"],
  [7, "inverse"],
]);

const resets = new Map([
  [22, ["bold", "dim"]],
  [23, ["italic"]],
  [24, ["underline"]],
  [27, ["inverse"]],
  [39, ["fg-"]],
  [49, ["bg-"]],
]);

function isInRange(code: number, low: number) {
  return code >= low && code <= low + 7;
}

function colorOf(code: number): string | undefined {
  if (isInRange(code, 30) || isInRange(code, 90)) {
    return `fg-${String(code)}`;
  }

  if (isInRange(code, 40) || isInRange(code, 100)) {
    return `bg-${String(code)}`;
  }

  return undefined;
}

function removeMatching(style: Set<string>, names: ReadonlyArray<string>) {
  const matches = [...style].filter((item) =>
    names.some((name) => (name.endsWith("-") ? item.startsWith(name) : item === name)),
  );

  for (const item of matches) {
    style.delete(item);
  }
}

function applyCode(style: Set<string>, code: number) {
  const name = attributes.get(code);
  const color = colorOf(code);

  if (code === 0) {
    style.clear();
  } else if (name) {
    style.add(name);
  } else if (color) {
    removeMatching(style, [color.slice(0, 3)]);
    style.add(color);
  } else {
    removeMatching(style, resets.get(code) ?? []);
  }
}

function numbers(parameters: string): Array<number> {
  return parameters ? parameters.split(";").map((part) => Number(part || "0")) : [];
}

export function runs(cells: ReadonlyArray<Cell>): Array<Run> {
  const result: Array<{ text: string; style: string }> = [];

  for (const { char, style } of cells) {
    const last = result.at(-1);

    if (last?.style === style) {
      last.text += char;
    } else {
      result.push({
        text: char,
        style,
      });
    }
  }

  return result;
}

function top(grid: Grid) {
  return Math.max(grid.lines.length - grid.rows, 0);
}

function shift(grid: Grid) {
  const excess = grid.lines.length - scrollback;

  if (excess <= trim) {
    return;
  }

  grid.lines.splice(0, excess);
  grid.dropped += excess;
  grid.row = Math.max(grid.row - excess, 0);

  const kept = [...grid.changed].map((item) => item - excess).filter((item) => item >= 0);

  grid.changed = new Set(kept);
}

function ensure(grid: Grid, index: number) {
  while (grid.lines.length <= index) {
    grid.lines.push([]);
    grid.changed.add(grid.lines.length - 1);
  }

  shift(grid);
}

function newline(grid: Grid) {
  grid.row += 1;
  grid.column = 0;
  ensure(grid, grid.row);
}

function put(grid: Grid, char: string) {
  if (grid.column >= grid.columns) {
    newline(grid);
  }

  const line = grid.lines[grid.row] ?? [];

  while (line.length < grid.column) {
    line.push({
      char: " ",
      style: "",
    });
  }

  line[grid.column] = {
    char,
    style: grid.styleKey,
  };

  grid.lines[grid.row] = line;
  grid.column += 1;
  grid.changed.add(grid.row);
}

function eraseLine(grid: Grid, mode: number) {
  const line = grid.lines[grid.row] ?? [];

  grid.lines[grid.row] = mode === 2 ? [] : line.slice(0, grid.column);
  grid.changed.add(grid.row);
}

function clear(grid: Grid) {
  for (let index = top(grid); index < grid.lines.length; index += 1) {
    grid.lines[index] = [];
    grid.changed.add(index);
  }

  grid.row = top(grid);
  grid.column = 0;
}

function setStyle(grid: Grid, codes: ReadonlyArray<number>) {
  const list = codes.length > 0 ? codes : [0];

  for (const code of list) {
    applyCode(grid.style, code);
  }

  grid.styleKey = [...grid.style].toSorted((left, right) => left.localeCompare(right)).join(" ");
}

type Action = (grid: Grid, first: number, values: ReadonlyArray<number>) => void;

const actions = new Map<string, Action>([
  [
    "A",
    (grid, first) => {
      grid.row = Math.max(grid.row - Math.max(first, 1), top(grid));
    },
  ],
  [
    "B",
    (grid, first) => {
      grid.row += Math.max(first, 1);
      ensure(grid, grid.row);
    },
  ],
  [
    "C",
    (grid, first) => {
      grid.column = Math.min(grid.column + Math.max(first, 1), grid.columns - 1);
    },
  ],
  [
    "D",
    (grid, first) => {
      grid.column = Math.max(grid.column - Math.max(first, 1), 0);
    },
  ],
  [
    "H",
    (grid, first, values) => {
      grid.row = top(grid) + Math.max(first - 1, 0);
      grid.column = Math.max((values[1] ?? 0) - 1, 0);
      ensure(grid, grid.row);
    },
  ],
  ["K", eraseLine],
  [
    "J",
    (grid, first) => {
      if (first === 2) {
        clear(grid);
      }
    },
  ],
  [
    "m",
    (grid, _first, values) => {
      setStyle(grid, values);
    },
  ],
]);

function isPlain(parameters: string) {
  return parameters.split(";").every((part) => isDigits(part));
}

function sequence(grid: Grid, text: string, start: number): number {
  if (!text.startsWith(csi, start)) {
    return start + 2;
  }

  for (let end = start + 2; end < text.length; end += 1) {
    const char = text.charAt(end);

    if (char >= "@" && char <= "~") {
      const parameters = text.slice(start + 2, end);
      const values = numbers(parameters);

      if (isPlain(parameters)) {
        actions.get(char)?.(grid, values[0] ?? 0, values);
      }

      return end + 1;
    }
  }

  return -1;
}

function control(grid: Grid, char: string) {
  switch (char) {
    case "\n": {
      newline(grid);

      break;
    }

    case "\r": {
      grid.column = 0;

      break;
    }

    case "\b": {
      grid.column = Math.max(grid.column - 1, 0);

      break;
    }

    case "\t": {
      const stop = Math.min((Math.floor(grid.column / 8) + 1) * 8, grid.columns);

      while (grid.column < stop) {
        put(grid, " ");
      }

      break;
    }

    default: {
      break;
    }
  }
}

function write(grid: Grid, input: string) {
  const text = grid.pending + input;
  let index = 0;

  grid.pending = "";

  while (index < text.length) {
    const char = String.fromCodePoint(text.codePointAt(index) ?? 0);

    if (char === escapeCode) {
      const next = index + 1 < text.length ? sequence(grid, text, index) : -1;

      if (next === -1) {
        grid.pending = text.slice(index);

        return;
      }

      index = next;
    } else {
      if (char === rubout || char < " ") {
        control(grid, char);
      } else {
        put(grid, char);
      }

      index += char.length;
    }
  }
}

export function createScreen(columns = 80, rows = 24): Screen {
  const grid: Grid = {
    columns,
    rows,
    lines: [[]],
    row: 0,
    column: 0,
    style: new Set(),
    styleKey: "",
    dropped: 0,
    changed: new Set([0]),
    pending: "",
  };

  return {
    write(text) {
      write(grid, text);
    },
    resize(nextColumns, nextRows) {
      grid.columns = Math.max(nextColumns, 1);
      grid.rows = Math.max(nextRows, 1);
    },
    lines: () => grid.lines,
    cursor: () => ({
      row: grid.row,
      column: grid.column,
    }),
    take() {
      const result = {
        dropped: grid.dropped,
        changed: grid.changed,
      };

      grid.dropped = 0;
      grid.changed = new Set();

      return result;
    },
    size: () => ({
      columns: grid.columns,
      rows: grid.rows,
    }),
  };
}
