import { input } from "./schema.ts";
import { build } from "../../../../../packages/site-build/src/index.ts";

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
