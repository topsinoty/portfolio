import { resultSchema } from "~/boot/schema";
import type { Built, Builder, BuilderOptions } from "~/boot/types";
import type { BuildResponse } from "@packages/site-build";
import { siteInputs } from "~/usr/lib/site/inputs";

export async function runWorker(
  url: string,
  message: unknown,
  stopped = "The build worker stopped. Your files are safe. Type build to try again.",
): Promise<unknown> {
  const worker = new Worker(url, { type: "module" });
  const { promise, resolve, reject } = Promise.withResolvers<unknown>();

  worker.addEventListener("message", (event) => {
    resolve(event.data);
  });

  worker.addEventListener("error", () => {
    reject(new Error(stopped));
  });

  worker.postMessage(message);

  try {
    return await promise;
  } finally {
    worker.terminate();
  }
}

export function createBuilder(options: BuilderOptions): Builder {
  const state: { generation: number; built?: Built } = { generation: 0 };

  return {
    async run(request) {
      state.generation += 1;
      const { generation } = state;
      const snapshot = await options.fs.snapshot();
      const files = siteInputs(new Map(request.files ?? snapshot.entries()));

      const data = await runWorker(options.workerUrl, {
        files,
        options: {
          profiles: request.profiles,
          base: request.base,
          sourceDateEpoch: options.sourceDateEpoch,
          releaseId: options.releaseId,
          origin: options.origin,
          features: { system: true },
        },
      });

      if (generation !== state.generation) {
        throw new Error("A newer build started. This result was discarded.");
      }

      const result: BuildResponse = resultSchema.parse(data);

      state.built = {
        generation,
        result,
        revision: snapshot.revision,
        finishedAt: Date.now(),
      };

      return state.built;
    },
    last: () => state.built,
  };
}
