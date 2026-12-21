import type { Files } from "@packages/core";
import { Instance, type BuildOptions } from "@packages/site-build";

export function build(files: Files, options: BuildOptions) {
  const result = new Instance({})
    .step({
      build: {
        files: new Map(files),
        options,
      },
    })
    .at(0);

  if (!result) {
    throw new Error("Site build returned no result");
  }

  return result.built;
}
