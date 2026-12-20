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
