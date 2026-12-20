type Cancel = () => void;

export type WatchPolicy = Readonly<{
  interval: number;
  deadline: number;
  budget: number;
}>;

export type Pulse = Readonly<{
  resident: number;
  heap?: number;
}>;

export type Fault = "hung" | "memory" | "crash";

interface Monitor {
  ping(): Promise<Pulse>;
  fail(reason: Fault): void;
  schedule(callback: Cancel, delay: number): Cancel;
}

export function watch(policy: WatchPolicy, monitor: Monitor) {
  const { interval, deadline, budget } = policy;
  const timers = new Set<Cancel>();
  let isActive = true;

  function stop() {
    isActive = false;

    for (const cancel of timers) {
      cancel();
    }

    timers.clear();
  }

  function fail(reason: Fault) {
    if (!isActive) {
      return;
    }

    stop();
    monitor.fail(reason);
  }

  function arm(callback: Cancel, delay: number) {
    const cancel = monitor.schedule(() => {
      timers.delete(cancel);
      callback();
    }, delay);

    timers.add(cancel);

    return cancel;
  }

  async function check() {
    const cancel = arm(() => {
      fail("hung");
    }, deadline);

    try {
      const { resident, heap = 0 } = await monitor.ping();

      cancel();
      timers.delete(cancel);

      if (Math.max(resident, heap) > budget) {
        fail("memory");

        return;
      }

      if (isActive) {
        arm(() => {
          void check();
        }, interval);
      }
    } catch {
      fail("crash");
    }
  }

  void check();

  return stop;
}
