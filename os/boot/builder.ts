import * as z from "zod/mini";
import type { FileSystem } from "../../packages/fs/src/index.ts";
import type { BuildResult } from "../../packages/site-build/src/index.ts";
import { siteInputs } from "../usr/lib/site/inputs.ts";

export interface BuildRequest {
  readonly profiles: "all" | ReadonlyArray<string>;
  readonly base: string;
  readonly files?: ReadonlyMap<string, Uint8Array>;
}
export interface Built {
  readonly revision: number;
  readonly generation: number;
  readonly result: BuildResult;
  readonly finishedAt: number;
}
export interface Builder {
  run(request: BuildRequest): Promise<Built>;
  last(): Built | undefined;
}
export interface BuilderOptions {
  readonly fs: FileSystem;
  readonly workerUrl: string;
  readonly releaseId: string;
  readonly sourceDateEpoch: number;
  readonly origin: string;
}

const diagnostic = z.object({
  code: z.enum([
    "E_PARSE",
    "E_SCHEMA",
    "E_REF",
    "E_FACT",
    "E_TEMPLATE",
    "E_MISSING",
    "E_PROFILE",
    "E_PATH",
    "E_LIMIT",
    "E_TODO",
  ]),
  severity: z.enum(["error", "warning"]),
  path: z.string(),
  message: z.string(),
  line: z.number(),
  column: z.number(),
});

const outputFiles = z.map(z.string(), z.instanceof(Uint8Array));

const resultSchema = z.union([
  z.object({
    ok: z.literal(true),
    files: outputFiles,
    diagnostics: z.array(diagnostic),
  }),
  z.object({
    ok: z.literal(false),
    diagnostics: z.array(diagnostic),
  }),
]);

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
