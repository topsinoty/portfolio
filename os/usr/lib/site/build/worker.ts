import { input } from "~/usr/lib/site/build/schema";
import { build } from "~/usr/lib/site/build/run";

function run(event: MessageEvent<unknown>) {
  const job = input.safeParse(event.data);

  if (!job.success) {
    throw new Error("Invalid build input");
  }

  postMessage(build(job.data.files, job.data.options));
}

addEventListener("message", (event: MessageEvent<unknown>) => {
  if (event.origin === "" || event.origin === location.origin) {
    run(event);
  }
});
