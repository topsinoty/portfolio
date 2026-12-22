import type { WatchCommand, WatchEffect } from "@packages/core";
import { createCore } from "~/usr/lib/runtime/core/native";
import type { Cancel, Monitor, Pulse, WatchPolicy } from "~/usr/lib/runtime/core/types";

export function watch(policy: WatchPolicy, monitor: Monitor) {
  const instance = createCore();
  const timers = new Map<number, Cancel>();
  let isActive = true;

  function apply(effect: WatchEffect) {
    if ("schedule" in effect) {
      const { id, token, delay } = effect.schedule;

      const cancel = monitor.schedule(() => {
        timers.delete(token);

        dispatch({
          timer: {
            id,
            token,
          },
        });
      }, delay);

      timers.set(token, cancel);
    }

    if ("cancel" in effect) {
      timers.get(effect.cancel.token)?.();
      timers.delete(effect.cancel.token);
    }

    if ("ping" in effect) {
      void ping(effect.ping.id, effect.ping.token);
    }

    if ("failed" in effect) {
      isActive = false;
      timers.clear();
      monitor.fail(effect.failed.reason);
    }

    if ("rejected" in effect) {
      throw new Error(effect.rejected.error);
    }
  }

  function dispatch(command: WatchCommand) {
    if (!isActive) {
      return;
    }

    const effects = instance.step({ watch: { command } });

    for (const effect of effects) {
      if ("watch" in effect) {
        apply(effect.watch.effect);
      }
    }
  }

  async function ping(id: number, token: number) {
    try {
      const pulse: Pulse = await monitor.ping();

      dispatch({
        pong: {
          id,
          token,
          pulse,
        },
      });
    } catch {
      dispatch({
        crash: {
          id,
          token,
        },
      });
    }
  }

  function stop() {
    if (!isActive) {
      return;
    }

    dispatch({ stop: { id: 1 } });
    isActive = false;
  }

  dispatch({
    start: {
      id: 1,
      policy,
    },
  });

  return stop;
}
