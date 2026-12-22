import * as z from "zod/mini";
import type { Running } from "~/boot/types";
import { actionRequest } from "~/lib/commands";
import { implemented } from "~/lib/runtime/distro";

const download = z.object({ url: z.string() });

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

    return ready(run.machine).compositor.open(program, args);
  },
  async "window@1.reload"({ run }: Call) {
    return ready(run.machine).compositor.reload();
  },
  async "packages@1.download"({ parameters }: Call) {
    const { url } = download.parse(parameters);
    const response = await fetch(`/_relay?url=${encodeURIComponent(url)}`);

    return {
      status: response.status,
      body: new Uint8Array(await response.arrayBuffer()),
    };
  },
  async "session@1.execute"({ run, parameters }: Call) {
    return ready(run.host).execute(actionRequest.parse(parameters));
  },
};

const handlers = new Map(Object.entries(calls));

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
