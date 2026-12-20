export type Entry = Readonly<{
  value: string;
  label: string;
  kind: string;
  description?: string;
}>;

export type Match = Readonly<{
  entry: Entry;
  positions: ReadonlyArray<number>;
}>;

export interface Picker {
  filter(query: string, limit?: number): ReadonlyArray<Match>;
  select(value: string): Entry | undefined;
  remember(value: string, at: number): void;
  recent(): ReadonlyMap<string, number>;
}

export type Scored = Match &
  Readonly<{
    spread: number;
    used: number;
  }>;

export type Filter = Picker["filter"];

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
