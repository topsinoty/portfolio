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
