export interface Picker {
  filter(query: string): ReadonlyArray<string>;
  select(value: string): string | undefined;
}

export function createPicker(entries: ReadonlyArray<string>): Picker {
  const values = [...entries];

  return {
    filter(query) {
      const needle = query.trim().toLocaleLowerCase();

      return values.filter((entry) => entry.toLocaleLowerCase().includes(needle));
    },
    select(value) {
      return values.includes(value) ? value : undefined;
    },
  };
}
