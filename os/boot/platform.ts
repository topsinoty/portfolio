import type { Running } from "./types.ts";
import { actionRequest } from "../usr/lib/commands/index.ts";
import { deliverySchema } from "../usr/lib/site/contract.ts";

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
  switch (`${service}.${method}`) {
    case "session@1.execute": {
      return ready(run.host).execute(actionRequest.parse(parameters));
    }

    case "site@1.target": {
      return {
        ...ready(run.desktop).nextPreview(),
        features: { system: true },
      };
    }

    case "site@1.deliver": {
      const { generation, files } = deliverySchema.parse(parameters);
      const problem = await ready(run.desktop).showPreview(generation, files);

      return problem ?? "";
    }

    default: {
      throw new Error("UNAVAILABLE");
    }
  }
}
