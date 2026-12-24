import * as z from "zod/mini";
import type { Running } from "~/boot/types";
import { implemented } from "~/lib/runtime/distro";
import { network } from "~/boot/drivers/network";

const opening = z.object({
  program: z.string(),
  args: z.array(z.string()),
});

function ready<T>(value: T | undefined): T {
  if (value === undefined) {
    throw new Error("UNAVAILABLE");
  }

  return value;
}

type Call = Readonly<{
  run: Running;
  parameters: unknown;
}>;

const calls = {
  async "window@1.open"({ run, parameters }: Call) {
    const { program, args } = opening.parse(parameters);

    return ready(run.display).open(program, args);
  },
  async "window@1.reload"({ run }: Call) {
    return ready(run.machine).compositor.reload();
  },
  async "session@1.reset"({ run }: Call) {
    return ready(run.host).reset();
  },
};

const handlers = new Map<string, (call: Call) => Promise<unknown>>([
  ...Object.entries(calls),
  ...Object.entries(network).map(([key, handle]): [string, (call: Call) => Promise<unknown>] => [
    key,
    async ({ parameters }) => handle(parameters),
  ]),
]);

export const browserServices = implemented(calls, "platform");

export async function platformCall(
  run: Running,
  service: string,
  method: string,
  parameters: unknown,
): Promise<unknown> {
  const handler = handlers.get(`${service}.${method}`);

  if (!handler) {
    throw new Error("UNAVAILABLE");
  }

  return handler({
    run,
    parameters,
  });
}
