import type { Files } from "~/usr/lib/runtime/core";
import { create, type BuildOptions } from "@packages/site-build";

export function build(files: Files, options: BuildOptions) {
  const result = create({})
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
