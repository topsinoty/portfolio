import { createCommand } from "~/usr/lib/command";

import { optionsFor, renderSaved, printDiagnostics } from "~/usr/lib/site/saved";

export const { spec, run } = createCommand(
  {
    grants: { uses: ["release@1"] },
    globals: ["clock", "wasm"],
    name: "check",
    usage: "check [path]",
    description: "Validate the site",
    count: [0, 1],
    sources: ["files"],
  },
  async ({ context, path }) => {
    const { result } = await renderSaved(context.fs, await optionsFor(context));

    return printDiagnostics(context, result.diagnostics, path(0, "/"));
  },
);
