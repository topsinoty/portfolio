import type { Logger } from "~/usr/lib/runtime/core";
import type { Cancel, Input, Schedule } from "~/usr/lib/runtime/kernel/types";

export const noop = () => undefined;

function noInput() {
  return noop;
}

export const empty: Input = {
  onData: noInput,
  onResize: noInput,
  onInterrupt: noInput,
};

export const silent = { write: () => undefined };

export function cancelAll(items: Set<Cancel>, logger: Logger) {
  for (const cancel of items) {
    try {
      cancel();
    } catch {
      logger.warn("A process subscription could not be revoked.");
    }
  }

  items.clear();
}

export function channels(input: Input, subscriptions: Set<Cancel>, signal: AbortSignal): Input {
  function listen(open: () => Cancel) {
    signal.throwIfAborted();
    const close = open();

    subscriptions.add(close);

    return () => {
      if (subscriptions.delete(close)) {
        close();
      }
    };
  }

  return {
    onData: (callback) => listen(() => input.onData(callback)),
    onResize: (callback) => listen(() => input.onResize(callback)),
    onInterrupt: (callback) => listen(() => input.onInterrupt(callback)),
  };
}

export async function bounded(
  operation: () => void | Promise<void>,
  ms: number,
  schedule: Schedule,
): Promise<void> {
  let cancel: Cancel = noop;

  const limit = new Promise<undefined>((resolve) => {
    cancel = schedule(() => {
      resolve(undefined);
    }, ms);
  });

  try {
    await Promise.race([Promise.try(operation), limit]);
  } catch {
    return;
  } finally {
    cancel();
  }
}
