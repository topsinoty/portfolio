import { createCore } from "~/usr/lib/runtime/core";
import type { Cancel, Monitor, Pulse, WatchPolicy } from "~/usr/lib/runtime/core";

export function watch(policy: WatchPolicy, monitor: Monitor) {
  const instance = createCore();
  const timers = new Map<number, Cancel>();
  let isActive = true;

  function apply(effect: ReturnType<typeof instance.step>[number]) {
    if (effect.type !== "watch") {
      return;
    }

    switch (effect.effect.type) {
      case "schedule": {
        const { id, token, delay } = effect.effect;

        const cancel = monitor.schedule(() => {
          timers.delete(token);

          dispatch({
            type: "timer",
            id,
            token,
          });
        }, delay);

        timers.set(token, cancel);
        break;
      }

      case "cancel": {
        timers.get(effect.effect.token)?.();
        timers.delete(effect.effect.token);
        break;
      }

      case "ping": {
        void ping(effect.effect.id, effect.effect.token);
        break;
      }

      case "failed": {
        isActive = false;
        timers.clear();
        monitor.fail(effect.effect.reason);
        break;
      }

      case "rejected": {
        throw new Error(effect.effect.error);
      }

      case "stopped": {
        break;
      }
    }
  }

  function dispatch(
    command: Extract<Parameters<typeof instance.step>[0], { type: "watch" }>["command"],
  ) {
    if (!isActive) {
      return;
    }

    const effects = instance.step({
      type: "watch",
      command,
    });

    for (const effect of effects) {
      apply(effect);
    }
  }

  async function ping(id: number, token: number) {
    try {
      const pulse: Pulse = await monitor.ping();

      dispatch({
        type: "pong",
        id,
        token,
        pulse,
      });
    } catch {
      dispatch({
        type: "crash",
        id,
        token,
      });
    }
  }

  function stop() {
    if (!isActive) {
      return;
    }

    dispatch({
      type: "stop",
      id: 1,
    });

    isActive = false;
  }

  dispatch({
    type: "start",
    id: 1,
    policy,
  });

  return stop;
}
