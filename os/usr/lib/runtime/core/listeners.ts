export function listeners<T extends ReadonlyArray<unknown>>() {
  const set = new Set<(...values: T) => void>();

  return {
    add: (listener: (...values: T) => void) => {
      set.add(listener);

      return () => {
        set.delete(listener);
      };
    },
    emit: (...values: T) => {
      for (const listener of set) {
        listener(...values);
      }
    },
    clear() {
      set.clear();
    },
    hasListeners: () => set.size > 0,
  };
}

export function sequence<T>(items: Iterable<T>, run: (item: T) => Promise<void>): Promise<void> {
  const iterator = items[Symbol.iterator]();

  async function step(): Promise<void> {
    const item = iterator.next();

    if (item.done) {
      return;
    }

    await run(item.value);
    await step();
  }

  return step();
}
