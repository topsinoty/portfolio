import { createCommand } from "../../lib/command/index.ts";

import {
  knownProfile,
  optionsFor,
  printDiagnostics,
  renderSaved,
  savedProfile,
} from "../../lib/site/saved.ts";
import { targetSchema } from "../../lib/site/contract.ts";

export const { spec, run } = createCommand(
  {
    grants: { uses: ["release@1", "site@1"] },
    globals: ["clock"],
    name: "build",
    usage: "build [--all | --profile name]",
    description: "Build the site",
    flags: {
      "--all": "Build all profiles",
      "--profile": "Choose a profile",
    },
    values: ["--profile"],
    exclusive: ["--all", "--profile"],
    sources: ["", "profiles"],
  },
  async ({ context, flags, print }) => {
    const named = flags.get("--profile") ?? (await savedProfile(context.fs));

    const profile =
      named === undefined || flags.has("--all") ? undefined : await knownProfile(context.fs, named);

    const site = await context.request("site@1");

    try {
      const { generation, base, features } = targetSchema.parse(await site.call("target"));
      const options = await optionsFor(context);

      const { result, revision } = await renderSaved(context.fs, {
        ...options,
        profiles: profile ? [profile] : "all",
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
