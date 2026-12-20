export interface Entry {
  readonly value: string;
  readonly label: string;
  readonly kind: string;
  readonly description?: string;
}
export interface Match {
  readonly entry: Entry;
  readonly positions: ReadonlyArray<number>;
}
export interface Picker {
  filter(query: string, limit?: number): ReadonlyArray<Match>;
  select(value: string): Entry | undefined;
  remember(value: string, at: number): void;
  recent(): ReadonlyMap<string, number>;
}

interface Scored extends Match {
  readonly spread: number;
  readonly used: number;
}

export function matchPositions(label: string, query: string): Array<number> | undefined {
  const haystack = label.toLowerCase();
  const positions: Array<number> = [];
  let from = 0;

  for (const char of query.toLowerCase().replaceAll(" ", "")) {
    const index = haystack.indexOf(char, from);

    if (index === -1) {
      return undefined;
    }

    positions.push(index);
    from = index + char.length;
  }

  return positions;
}

function tighten(label: string, query: string, positions: ReadonlyArray<number>) {
  const last = positions.at(-1);

  if (last === undefined) {
    return positions;
  }

  const text = label.toLowerCase();
  const letters = query.toLowerCase().replaceAll(" ", "");
  const tight: Array<number> = [];
  let to = last;

  for (let at = letters.length - 1; at >= 0; at -= 1) {
    const index = text.lastIndexOf(letters.charAt(at), to);

    tight.unshift(index);
    to = index - 1;
  }

  return tight;
}

function score(entry: Entry, query: string, recent: ReadonlyMap<string, number>): Array<Scored> {
  const loose = matchPositions(entry.label, query);

  if (!loose) {
    return [];
  }

  const positions = tighten(entry.label, query, loose);
  const first = positions[0] ?? 0;
  const last = positions.at(-1) ?? 0;

  return [
    {
      entry,
      positions,
      spread: positions.length > 0 ? last - first - positions.length + 1 + first / 100 : 0,
      used: recent.get(entry.value) ?? 0,
    },
  ];
}

function compare(left: Scored, right: Scored) {
  return (
    left.spread - right.spread ||
    right.used - left.used ||
    left.entry.label.length - right.entry.label.length ||
    left.entry.label.localeCompare(right.entry.label)
  );
}

export function createPicker(
  entries: ReadonlyArray<Entry>,
  history: ReadonlyMap<string, number> = new Map(),
): Picker {
  const recent = new Map(history);

  return {
    filter(query, limit = 50) {
      const scored = entries.flatMap((entry) => score(entry, query, recent));

      return scored
        .toSorted(compare)
        .slice(0, limit)
        .map(({ entry, positions }) => ({
          entry,
          positions,
        }));
    },
    select: (value) => entries.find((entry) => entry.value === value),
    remember(value, at) {
      recent.set(value, at);
    },
    recent: () => recent,
  };
}

export function parseRecent(text: string): Map<string, number> {
  const recent = new Map<string, number>();

  for (const line of text.split("\n")) {
    const split = line.indexOf("\t");
    const at = Number(line.slice(0, split));

    if (split > 0 && Number.isSafeInteger(at)) {
      recent.set(line.slice(split + 1), at);
    }
  }

  return recent;
}

export function formatRecent(recent: ReadonlyMap<string, number>, limit = 200): string {
  return [...recent]
    .toSorted((left, right) => right[1] - left[1])
    .slice(0, limit)
    .map(([value, at]) => `${String(at)}\t${value}`)
    .join("\n");
}
