import type { Logger } from "@packages/core";
import type { ExitResult, SystemEvent } from "~/usr/lib/runtime/kernel/types";

export function createEvents(logger: Logger) {
  let sequence = 0;
  const listeners = new Set<(event: SystemEvent) => void>();
  const pending: Array<SystemEvent> = [];
  let isDispatching = false;

  function notify(kind: SystemEvent["kind"], pid: number, result?: ExitResult) {
    sequence += 1;

    pending.push(
      Object.freeze({
        kind,
        pid,
        sequence,
        ...(result && { result }),
      }),
    );

    if (isDispatching) {
      return;
    }

    isDispatching = true;

    for (const event of pending) {
      for (const listener of listeners) {
        try {
          listener(event);
        } catch {
          logger.warn("A state listener failed.");
        }
      }
    }

    pending.length = 0;
    isDispatching = false;
  }

  return {
    notify,
    sequence: () => sequence,
    subscribe(listener: (event: SystemEvent) => void) {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };
}
