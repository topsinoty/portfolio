import * as z from "zod/mini";
import { messageOf } from "~/usr/lib/runtime/core";
import { compileModule } from "~/usr/lib/runtime/compile";

const job = z.object({
  bytes: z.instanceof(Uint8Array),
  services: z.record(z.string(), z.string()),
});

async function run(data: unknown) {
  try {
    const { bytes, services } = job.parse(data);

    const dependencies = new Map(Object.entries(services));

    postMessage(await compileModule(bytes, dependencies));
  } catch (error) {
    postMessage({ failed: messageOf(error) });
  }
}

addEventListener("message", (event: MessageEvent<unknown>) => {
  if (event.origin === "" || event.origin === location.origin) {
    void run(event.data);
  }
});
