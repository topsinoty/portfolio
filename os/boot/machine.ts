import type { Drivers } from "~/boot/types";
import type { Fault, Link } from "~/lib/runtime/core";
import { link } from "~/lib/runtime/core/port";
import { watch } from "~/lib/runtime/core/watch";
import type { Control, Platform } from "~/lib/runtime/ports";
import type { Plan } from "~/lib/runtime/types";
import { createHosts } from "~/boot/drivers/hosts";

export async function powerOn(
  plan: Plan,
  drivers: Drivers,
  linked: (kernel: Link<Control>) => void = () => undefined,
) {
  const hosts = createHosts(drivers);
  const { methods } = hosts;
  const process = new MessageChannel();
  const services = new MessageChannel();
  const kernel = link<Control>(process.port1);
  const platform = link(services.port1);
  const key = "kernel";
  const { driver, terminal, output, changed, failed, report, schedule } = drivers;
  let isClosed = false;

  linked(kernel);

  platform.expose<Platform>({
    ...methods,
    driver,
    terminal,
    output,
    changed,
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
    await kernel.call("boot", plan);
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
