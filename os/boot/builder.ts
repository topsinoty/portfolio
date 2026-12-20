import { resultSchema } from "./schema.ts";
import type { Built, Builder, BuilderOptions } from "./types.ts";
import type { BuildResult } from "../../packages/site-build/src/index.ts";
import { siteInputs } from "../usr/lib/site/inputs.ts";

async function runWorker(url: string, message: unknown): Promise<unknown> {
  const worker = new Worker(url, { type: "module" });
  const { promise, resolve, reject } = Promise.withResolvers<unknown>();

  worker.addEventListener("message", (event) => {
    resolve(event.data);
  });

  worker.addEventListener("error", () => {
    reject(new Error("The build worker stopped. Your files are safe. Type build to try again."));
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

      const result: BuildResult = resultSchema.parse(data);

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
