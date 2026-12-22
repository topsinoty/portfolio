import type { Running } from "~/boot/types";
import { actionRequest } from "~/usr/lib/commands";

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
  if (`${service}.${method}` !== "session@1.execute") {
    throw new Error("UNAVAILABLE");
  }

  return ready(run.host).execute(actionRequest.parse(parameters));
}
