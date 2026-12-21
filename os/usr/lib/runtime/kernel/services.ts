import type { Action, Handle, Provider } from "~/usr/lib/runtime/kernel/types";

export function service(spec: Omit<Provider, "open">, run: Action): Provider {
  return {
    ...spec,
    open(client): Handle {
      return {
        call: (method, parameters) => Promise.try(run, method, parameters, client),
        on() {
          throw new Error("NOT_FOUND");
        },
        close: () => undefined,
      };
    },
  };
}
