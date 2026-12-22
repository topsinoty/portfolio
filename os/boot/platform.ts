import * as z from "zod/mini";
import type { Running } from "~/boot/types";
import { actionRequest } from "~/lib/commands";

const download = z.object({ url: z.string() });

const opening = z.object({
  program: z.string(),
  args: z.array(z.string()),
});

export const browserServices = {
  "session@1": "kernel",
  "window@1": "platform",
  "packages@1": "platform",
};

function ready<T>(value: T | undefined): T {
  if (value === undefined) {
    throw new Error("UNAVAILABLE");
  }

  return value;
}

export async function platformCall(
  run: Running,
  service: string,
  method: string,
  parameters: unknown,
): Promise<unknown> {
  const call = `${service}.${method}`;

  if (call === "window@1.open") {
    const { program, args } = opening.parse(parameters);

    return ready(run.machine).compositor.open(program, args);
  }

  if (call === "packages@1.download") {
    const { url } = download.parse(parameters);
    const response = await fetch(`/_relay?url=${encodeURIComponent(url)}`);

    return {
      status: response.status,
      body: new Uint8Array(await response.arrayBuffer()),
    };
  }

  if (call === "window@1.reload") {
    return ready(run.machine).compositor.reload();
  }

  if (call !== "session@1.execute") {
    throw new Error("UNAVAILABLE");
  }

  return ready(run.host).execute(actionRequest.parse(parameters));
}
