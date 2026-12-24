import type { Journal, SystemEvent } from "~/lib/runtime/kernel/types";

export function createEvents(journal: Journal) {
  const listeners = new Set<(event: SystemEvent) => void>();
  const pending: Array<SystemEvent> = [];
  let isDispatching = false;

  function publish(event: SystemEvent) {
    pending.push(event);

    if (isDispatching) {
      return;
    }

    isDispatching = true;

    for (const item of pending) {
      for (const listener of listeners) {
        try {
          listener(item);
        } catch {
          journal("A state listener failed.");
        }
      }
    }

    pending.length = 0;
    isDispatching = false;
  }

  return {
    publish,
    subscribe(listener: (event: SystemEvent) => void) {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };
}
