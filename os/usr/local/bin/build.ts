import { createCommand } from "~/usr/lib/command";

import { optionsFor, printDiagnostics, renderSaved } from "~/usr/lib/site/saved";
import { targetSchema } from "~/usr/lib/site/contract";

export const { spec, run } = createCommand(
  {
    grants: { uses: ["release@1", "site@1"] },
    name: "build",
    usage: "build",
    description: "Build the site",
  },
  async ({ context, print }) => {
    const site = await context.request("site@1");

    try {
      const { generation, base, features } = targetSchema.parse(await site.call("target"));
      const options = await optionsFor(context);

      const { result, revision } = await renderSaved(context.fs, {
        ...options,
        profiles: "all",
        base,
        features,
      });

      if (!result.ok) {
        return printDiagnostics(context, result.diagnostics);
      }

      const message = await site.call("deliver", {
        generation,
        revision,
        files: result.files,
      });

      print(`Built ${String(result.files.size)} files from saved revision ${String(revision)}.`);

      if (typeof message === "string" && message) {
        print(message);
      }

      return 0;
    } finally {
      site.close();
    }
  },
);
