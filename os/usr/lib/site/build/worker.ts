import { z } from "zod";
import { build } from "../../../../../packages/site-build/src/index.ts";

const files = z.map(z.string(), z.instanceof(Uint8Array));
const profiles = z.union([z.literal("all"), z.array(z.string())]);

const options = z.strictObject({
  profiles,
  sourceDateEpoch: z.int(),
  releaseId: z.string(),
  origin: z.string(),
  base: z.string(),
  features: z.record(z.string(), z.boolean()),
});

const input = z.strictObject({
  files,
  options,
});

async function run(event: MessageEvent<unknown>) {
  const job = input.safeParse(event.data);

  if (!job.success) {
    throw new Error("Invalid build input");
  }

  postMessage(await build(job.data.files, job.data.options));
}

addEventListener("message", (event: MessageEvent<unknown>) => {
  if (event.origin === "" || event.origin === location.origin) {
    void run(event);
  }
});
