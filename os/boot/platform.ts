import type { Running } from "~/boot/types";
import { actionRequest } from "~/usr/lib/commands";
import { deliverySchema } from "~/usr/lib/site/contract";
import * as z from "zod/mini";

const download = z.object({ url: z.string() });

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
        ...ready(run.display).nextPreview(),
        features: { system: true },
      };
    }

    case "site@1.deliver": {
      const { generation, files } = deliverySchema.parse(parameters);
      const problem = await ready(run.display).showPreview(generation, files);

      return problem ?? "";
    }

    case "packages@1.download": {
      const { url } = download.parse(parameters);
      const response = await fetch(`/_relay?url=${encodeURIComponent(url)}`);

      return {
        status: response.status,
        body: new Uint8Array(await response.arrayBuffer()),
      };
    }

    default: {
      throw new Error("UNAVAILABLE");
    }
  }
}
