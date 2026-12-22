import type { Files } from "~/usr/lib/runtime/core";
import { create, type BuildOptions } from "@packages/site-build";
import { ask } from "~/usr/lib/runtime/package";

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
