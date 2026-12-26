import type { Ports, Plan, Installed } from "~/lib/runtime/types";
import { link } from "~/lib/runtime/core/port";
import { service, type Launch } from "~/lib/runtime/kernel";

export const kernelCalls = {
  "process@1.snapshot": (ports: Ports) => ports.kernel().snapshot(),
  "workspace@1.status": (ports: Ports) => ports.files.workspace(),
};

export const sessionCalls = { "session@1.reset": async (ports: Ports) => ports.reset() };

const kernelHandlers = new Map<string, (ports: Ports) => unknown>(
  Object.entries({ ...kernelCalls, ...sessionCalls }),
);

export function createRouter(plan: Plan, ports: Ports) {
  function connect(item: Installed, process: Launch) {
    const { port1, port2 } = new MessageChannel();

    const channel = link(port1);

    const { signal } = process;

    if (item.kind === "session" || item.uses?.includes("os@1")) {
      channel.expose({ commands: () => plan.commands });
    }

    signal.addEventListener(
      "abort",
      () => {
        channel.close();
      },
      { once: true },
    );

    return port2;
  }

  async function forward(provider: string, key: string, input: unknown, caller: number) {
    const driver = await ports.driver(provider);

    return driver.remote[key]?.(input, caller);
  }

  const providers = plan.services.map(({ methods, ...spec }) =>
    service(spec, (method, input, client): unknown => {
      const { provider, name } = spec;

      if (!methods.includes(method)) {
        throw new Error("NOT_FOUND");
      }

      const answer = kernelHandlers.get(`${name}.${method}`);

      if (provider === "kernel" && answer) {
        return answer(ports);
      }

      if (provider === "kernel") {
        throw new Error("UNAVAILABLE");
      }

      return forward(provider, `${name}.${method}`, input, client.pid);
    }),
  );

  return { providers, connect };
}
