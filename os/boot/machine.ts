import { link, watch, type Fault } from "../../packages/core/src/index.ts";
import type { FsStatus } from "../../packages/fs/src/index.ts";
import type { Schedule } from "../../packages/kernel/src/index.ts";
import type { Control, Platform } from "../usr/lib/runtime/ports.ts";
import type { HostMethods } from "../usr/lib/runtime/executable.ts";
import type { Plan } from "../usr/lib/runtime/plan.ts";
import { createHosts } from "./hosts.ts";

type Drivers = Omit<Platform, keyof HostMethods> &
  Parameters<typeof createHosts>[0] &
  Readonly<{
    schedule: Schedule;
  }>;

export async function powerOn(plan: Plan, status: FsStatus, drivers: Drivers) {
  const hosts = createHosts(drivers);
  const { methods } = hosts;
  const process = new MessageChannel();
  const services = new MessageChannel();
  const kernel = link<Control>(process.port1);
  const platform = link(services.port1);
  const key = "kernel";
  const { driver, output, changed, invoke, failed, report, schedule } = drivers;
  let isClosed = false;

  platform.expose<Platform>({
    ...methods,
    driver,
    output,
    changed,
    invoke,
    failed,
    report,
  });

  methods.open(key);

  function stop() {
    if (isClosed) {
      return;
    }

    isClosed = true;
    stopWatch();
    kernel.close();
    platform.close();
    hosts.close();
  }

  function fault(reason: Fault) {
    stop();
    failed(`Kernel stopped (${reason})`);
  }

  const stopWatch = watch(plan.kernel.policy, {
    schedule,
    ping: () => methods.ping(key),
    fail: fault,
  });

  try {
    await methods.launch(key, 1, plan.kernel.path, process.port2, services.port2);
    await kernel.call("boot", plan, status);
  } catch (error) {
    stop();
    throw error;
  }

  return {
    kernel,
    stop,
    async shutdown() {
      if (!isClosed) {
        try {
          await kernel.call("shutdown");
        } finally {
          stop();
        }
      }
    },
  };
}
