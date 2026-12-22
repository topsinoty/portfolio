import type { Files } from "~/lib/runtime/core";
import { create, type BuildOptions } from "@packages/site-build";
import { ask } from "~/lib/runtime/package";

export function build(files: Files, options: BuildOptions) {
  return ask(
    create({}),
    {
      build: {
        files: new Map(files),
        options,
      },
    },
    "built",
  );
}
