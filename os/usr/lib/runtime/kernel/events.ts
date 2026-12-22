import type { Logger } from "~/usr/lib/runtime/core";
import type { ExitResult, SystemEvent, EventKind } from "~/usr/lib/runtime/kernel/types";
import type { KernelMachine } from "~/usr/lib/runtime/kernel/client";

export function createEvents(machine: KernelMachine, logger: Logger) {
  const listeners = new Set<(event: SystemEvent) => void>();
  const pending: Array<SystemEvent> = [];
  let isDispatching = false;

  function notify(kind: EventKind, pid: number, result?: ExitResult) {
    pending.push(machine.event(kind, pid, result));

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
    sequence: () => machine.sequence(),
    subscribe(listener: (event: SystemEvent) => void) {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };
}
