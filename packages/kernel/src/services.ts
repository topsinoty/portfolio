import type { Action, Handle, ProgramContext, Provider } from "./types.ts";

export async function invoke(
  context: Pick<ProgramContext, "request">,
  name: string,
  method: string,
  parameters?: unknown,
): Promise<unknown> {
  const handle = await context.request(name);

  try {
    return await handle.call(method, parameters);
  } finally {
    handle.close();
  }
}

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
