import type { core } from "@packages/core";
import { createCore } from "~/lib/runtime/core/native";
import type { Cancel, Monitor, Pulse, WatchPolicy } from "~/lib/runtime/core/types";

export function watch(policy: WatchPolicy, monitor: Monitor) {
  const instance = createCore();
  const timers = new Map<number, Cancel>();
  let isActive = true;

  function apply(effect: core.WatchEffect) {
    switch (effect.tag) {
      case "schedule": {
        const { id, token, delay } = effect.val;

        const cancel = monitor.schedule(() => {
          timers.delete(token);

          dispatch({
            tag: "timer",
            val: {
              id,
              token,
            },
          });
        }, delay);

        timers.set(token, cancel);

        return;
      }

      case "cancel": {
        timers.get(effect.val.token)?.();
        timers.delete(effect.val.token);

        return;
      }

      case "ping": {
        void ping(effect.val.id, effect.val.token);

        return;
      }

      case "failed": {
        isActive = false;
        timers.clear();
        monitor.fail(effect.val.reason);

        return;
      }

      case "rejected": {
        throw new Error(effect.val.error);
      }

      case "stopped": {
        return;
      }
    }
  }

  function dispatch(command: core.WatchCommand) {
    if (!isActive) {
      return;
    }

    const effects = instance.step({
      tag: "watch",
      val: command,
    });

    for (const effect of effects) {
      if (effect.tag === "watch") {
        apply(effect.val);
      }
    }
  }

  async function ping(id: number, token: number) {
    try {
      const pulse: Pulse = await monitor.ping();

      dispatch({
        tag: "pong",
        val: {
          id,
          token,
          pulse,
        },
      });
    } catch {
      dispatch({
        tag: "crash",
        val: {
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

    dispatch({
      tag: "stop",
      val: 1,
    });

    isActive = false;
  }

  dispatch({
    tag: "start",
    val: {
      id: 1,
      policy,
    },
  });

  return stop;
}
